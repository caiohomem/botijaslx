import { Cylinder } from '../../domain/cylinder';
import { createHistoryEntry } from '../../domain/cylinderHistoryEntry';
import { InvalidOperationError } from '../../domain/errors';
import { sameGuid, type Guid } from '../../domain/ids';
import type { Instant } from '../../domain/instant';
import { compareInstants } from '../../domain/instant';
import {
  parseFulfillmentMethod,
  RefillOrder,
  type FulfillmentMethod,
  type RefillOrderStatus,
} from '../../domain/refillOrder';
import type {
  CustomerRepository,
  CylinderHistoryRepository,
  CylinderRepository,
  RefillOrderRepository,
} from '../../domain/repositories';
import { LabelToken } from '../../domain/valueObjects';
import { failure, success, type Result } from '../result';
import { toCylinderDto, type CylinderDto } from './dto';

/** Closes one intake: already-labelled and new cylinders go into the same order. */
export type CloseIntakeCommand = {
  customerId: Guid;
  fulfillmentMethod?: string;
  refillPaid?: boolean;
  shippingPaid?: boolean;
  existingCylinderIds?: readonly Guid[] | null;
  newCylinderCount?: number;
};

export type CloseIntakeResultDto = {
  orderId: Guid;
  customerId: Guid;
  status: RefillOrderStatus;
  fulfillmentMethod: FulfillmentMethod;
  refillPaid: boolean;
  shippingPaid: boolean;
  createdAt: Instant;
  /** True when the cylinders joined an open order that already existed. */
  reusedExistingOrder: boolean;
  cylinderCount: number;
  /** Cylinders added by this intake (for label printing). */
  addedCylinders: CylinderDto[];
  /** Every cylinder on the order after this intake. */
  cylinders: CylinderDto[];
};

export type CloseIntakeDeps = {
  orders: RefillOrderRepository;
  cylinders: CylinderRepository;
  history: CylinderHistoryRepository;
  customers: CustomerRepository;
};

const RECEIVED_DETAILS = 'Botija recebida para enchimento';
const MISSED_EXIT_DETAILS = 'Saída registada na entrada: a botija voltou sem ter sido dada saída';

/**
 * Intake in a single transaction. The frontend used to chain several HTTP calls, which
 * left partial state when one failed and split a visit into two orders: the small one
 * became ready on its own and sent the WhatsApp message early.
 */
export async function closeIntake(
  command: CloseIntakeCommand,
  deps: CloseIntakeDeps,
): Promise<Result<CloseIntakeResultDto>> {
  const { orders, cylinders, history, customers } = deps;

  const fulfillmentMethod = parseFulfillmentMethod(command.fulfillmentMethod ?? 'Pickup');
  if (fulfillmentMethod == null) {
    return failure('Fulfillment method inválido');
  }

  const customer = await customers.findById(command.customerId);
  if (customer == null) {
    return failure('Cliente não encontrado');
  }

  const existingIds = Array.from(new Set((command.existingCylinderIds ?? []).map((id) => id.toLowerCase())));
  const newCount = Math.max(0, command.newCylinderCount ?? 0);
  const refillPaid = command.refillPaid ?? false;
  const shippingPaid = command.shippingPaid ?? false;

  if (existingIds.length === 0 && newCount === 0) {
    return failure('Adicione pelo menos uma botija ao pedido');
  }

  if (newCount > 100) {
    return failure('Quantidade de botijas novas demasiado alta');
  }

  // Cylinders that left the shop without anyone pressing Deliver are still Ready. When
  // they come back, intake records that exit first and only then opens the new cycle.
  await settleCylindersReturnedWithoutExit(existingIds, deps);

  // One visit, one order: reuse the customer's open order with the same fulfillment
  // method so cylinders handed over in separate steps stay together.
  const openOrders = await orders.findOpenOrdersByCustomer(command.customerId);
  let order: RefillOrder | null =
    openOrders
      .filter((o) => o.fulfillmentMethod === fulfillmentMethod)
      .sort((a, b) => compareInstants(b.createdAt, a.createdAt))[0] ?? null;

  if (order != null) {
    const candidateId = order.orderId;
    let promotedAway = false;
    await orders.executeLocked(candidateId, async () => {
      const fresh = await orders.findById(candidateId);
      if (fresh == null || fresh.status !== 'Open') {
        promotedAway = true;
        return;
      }

      const existingCylinders = await cylinders.findByOrderId(candidateId);
      fresh.recalculateStatus(existingCylinders);
      if (fresh.status !== 'Open') {
        promotedAway = true;
        await orders.saveChanges();
      }
    });

    order = promotedAway ? null : await orders.findById(candidateId);
  }

  const reusedExistingOrder = order != null;

  if (order == null) {
    order = RefillOrder.create(command.customerId, fulfillmentMethod, refillPaid, shippingPaid);
    await orders.add(order);
  } else {
    order.updateFulfillmentDetails(
      fulfillmentMethod,
      order.refillPaid || refillPaid,
      order.shippingPaid || shippingPaid,
    );
  }

  const addedCylinders: Cylinder[] = [];

  for (const cylinderId of existingIds) {
    const cylinder = await cylinders.findById(cylinderId);
    if (cylinder == null) {
      return failure(`Botija ${cylinderId} não encontrada`);
    }

    if (order.hasCylinder(cylinderId)) {
      return failure(`Botija #${cylinder.sequentialNumber} já está neste pedido`);
    }

    const openOrderId = await cylinders.findOpenOrderId(cylinderId);
    if (openOrderId != null && !sameGuid(openOrderId, order.orderId)) {
      return failure(`Botija #${cylinder.sequentialNumber} já está noutro pedido aberto`);
    }

    try {
      cylinder.receiveForRefill();
    } catch (error) {
      if (error instanceof InvalidOperationError) {
        return failure(`Botija #${cylinder.sequentialNumber}: ${error.message}`);
      }
      throw error;
    }

    order.addCylinder(cylinder);
    await history.add(
      createHistoryEntry(cylinder.cylinderId, 'Received', { details: RECEIVED_DETAILS, orderId: order.orderId }),
    );

    addedCylinders.push(cylinder);
  }

  for (let i = 0; i < newCount; i++) {
    const cylinder = Cylinder.create(0);
    await cylinders.add(cylinder);
    order.addCylinder(cylinder);

    await history.add(
      createHistoryEntry(cylinder.cylinderId, 'Received', { details: RECEIVED_DETAILS, orderId: order.orderId }),
    );

    const labelToken = LabelToken.create(`${order.orderId}-${cylinder.sequentialNumber}`);
    const labelOwner = await cylinders.findByLabelToken(labelToken);
    if (labelOwner != null && !sameGuid(labelOwner.cylinderId, cylinder.cylinderId)) {
      return failure(`Etiqueta ${labelToken.value} já está em uso por outra botija`);
    }

    cylinder.assignLabel(labelToken);
    await history.add(
      createHistoryEntry(cylinder.cylinderId, 'LabelAssigned', {
        details: `Etiqueta atribuída: ${labelToken.value}`,
        orderId: order.orderId,
      }),
    );

    addedCylinders.push(cylinder);
  }

  // The repositories share one unit of work, so this saves order, cylinders and history.
  await orders.saveChanges();

  const orderCylinders = await cylinders.findByOrderId(order.orderId);

  return success({
    orderId: order.orderId,
    customerId: order.customerId,
    status: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    refillPaid: order.refillPaid,
    shippingPaid: order.shippingPaid,
    createdAt: order.createdAt,
    reusedExistingOrder,
    cylinderCount: orderCylinders.length,
    addedCylinders: addedCylinders.map(toCylinderDto),
    cylinders: [...orderCylinders].sort((a, b) => a.sequentialNumber - b.sequentialNumber).map(toCylinderDto),
  });
}

async function settleCylindersReturnedWithoutExit(cylinderIds: readonly Guid[], deps: CloseIntakeDeps): Promise<void> {
  const { orders, cylinders, history } = deps;
  const returningByOrder = new Map<Guid, Guid[]>();
  let settledOutsideAnOrder = false;

  for (const cylinderId of cylinderIds) {
    const cylinder = await cylinders.findById(cylinderId);
    if (cylinder?.state !== 'Ready') {
      continue;
    }

    const order = await orders.findByCylinderId(cylinderId);
    if (order == null || (order.status !== 'Open' && order.status !== 'ReadyForPickup')) {
      cylinder.markAsDelivered();
      await history.add(createHistoryEntry(cylinder.cylinderId, 'Delivered', { details: MISSED_EXIT_DETAILS }));
      settledOutsideAnOrder = true;
      continue;
    }

    const key = order.orderId.toLowerCase();
    const ids = returningByOrder.get(key) ?? [];
    ids.push(cylinderId);
    returningByOrder.set(key, ids);
  }

  if (settledOutsideAnOrder) {
    await cylinders.saveChanges();
    await history.saveChanges();
  }

  for (const [orderId, returningIds] of returningByOrder) {
    await orders.executeLocked(orderId, async () => {
      const order = await orders.findById(orderId);
      if (order == null || (order.status !== 'Open' && order.status !== 'ReadyForPickup')) {
        return;
      }

      const onOrder = await cylinders.findByOrderId(orderId);
      const returning = new Set(returningIds.map((id) => id.toLowerCase()));
      const settled = new Set<string>();
      for (const cylinder of onOrder) {
        if (!returning.has(cylinder.cylinderId.toLowerCase()) || cylinder.state !== 'Ready') {
          continue;
        }
        cylinder.markAsDelivered();
        settled.add(cylinder.cylinderId.toLowerCase());
        await history.add(
          createHistoryEntry(cylinder.cylinderId, 'Delivered', { details: MISSED_EXIT_DETAILS, orderId: order.orderId }),
        );
      }

      const allDelivered = onOrder.length > 0 && onOrder.every((cylinder) => cylinder.state === 'Delivered');
      if (allDelivered) {
        order.recalculateStatus(onOrder);
      } else {
        for (const id of settled) {
          order.releaseCylinder(id);
        }

        const remaining = onOrder.filter((cylinder) => !settled.has(cylinder.cylinderId.toLowerCase()));
        order.recalculateStatus(remaining);
      }

      await cylinders.saveChanges();
      await orders.saveChanges();
      await history.saveChanges();
    });
  }
}
