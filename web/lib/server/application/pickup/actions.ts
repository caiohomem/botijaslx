import { createHistoryEntry } from '../../domain/cylinderHistoryEntry';
import { InvalidOperationError } from '../../domain/errors';
import { sameGuid, type Guid } from '../../domain/ids';
import { jsonDate } from '../../domain/instant';
import { RefillOrder } from '../../domain/refillOrder';
import type { CylinderHistoryRepository, CylinderRepository, RefillOrderRepository } from '../../domain/repositories';
import { failure, success, type Result } from '../result';

type Deps = {
  orders: RefillOrderRepository;
  cylinders: CylinderRepository;
  history: CylinderHistoryRepository;
};

function caught(error: unknown): string | null {
  return error instanceof InvalidOperationError ? error.message : null;
}

export type DeliverCylinderResultDto = {
  cylinderId: Guid;
  state: string;
  orderId: Guid;
  orderStatus: string;
  totalCylinders: number;
  deliveredCylinders: number;
  isOrderComplete: boolean;
};

export async function deliverCylinder(command: { orderId: Guid; cylinderId: Guid }, deps: Deps): Promise<Result<DeliverCylinderResultDto>> {
  let result: Result<DeliverCylinderResultDto> | null = null;
  await deps.orders.executeLocked(command.orderId, async () => {
    result = await deliverLocked(command, deps);
  });
  return result ?? failure('Pedido não encontrado');
}

async function deliverLocked(command: { orderId: Guid; cylinderId: Guid }, deps: Deps): Promise<Result<DeliverCylinderResultDto>> {
  const order = await deps.orders.findById(command.orderId);
  if (order == null) {
    return failure('Pedido não encontrado');
  }
  if (order.fulfillmentMethod !== 'Pickup') {
    return failure('Este pedido está marcado para envio. Use a ação de expedição.');
  }
  if (!order.cylinders.some((ref) => sameGuid(ref.cylinderId, command.cylinderId))) {
    return failure('Botija não pertence a este pedido');
  }

  const allCylinders = await deps.cylinders.findByOrderId(order.orderId);
  if (order.status === 'Open') {
    order.recalculateStatus(allCylinders);
  }
  if (order.status !== 'ReadyForPickup') {
    return failure(`Pedido não está pronto para recolha. Status atual: ${order.status}`);
  }

  const cylinder = allCylinders.find((item) => sameGuid(item.cylinderId, command.cylinderId));
  if (cylinder == null) {
    return failure('Botija não encontrada');
  }

  try {
    cylinder.markAsDelivered();
  } catch (error) {
    const message = caught(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }

  order.recalculateStatus(allCylinders);
  await deps.history.add(
    createHistoryEntry(cylinder.cylinderId, 'Delivered', { details: 'Botija entregue ao cliente', orderId: order.orderId }),
  );
  await deps.cylinders.saveChanges();
  await deps.orders.saveChanges();
  await deps.history.saveChanges();

  return success({
    cylinderId: cylinder.cylinderId,
    state: cylinder.state,
    orderId: order.orderId,
    orderStatus: order.status,
    totalCylinders: allCylinders.length,
    deliveredCylinders: allCylinders.filter((item) => item.state === 'Delivered').length,
    isOrderComplete: (order.status as string) === 'Completed',
  });
}

export async function markOrderNotified(orderId: Guid, orders: RefillOrderRepository): Promise<Result<{ orderId: Guid; notifiedAt: string }>> {
  const order = await orders.findById(orderId);
  if (order == null) {
    return failure('Pedido não encontrado');
  }
  try {
    order.markAsNotified();
  } catch (error) {
    const message = caught(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }
  await orders.saveChanges();
  return success({ orderId: order.orderId, notifiedAt: jsonDate(order.notifiedAt!) });
}

export type MarkOrderShippedResultDto = {
  orderId: Guid;
  orderStatus: string;
  shippedAt: string;
  totalCylinders: number;
};

export async function markOrderShipped(orderId: Guid, deps: Deps): Promise<Result<MarkOrderShippedResultDto>> {
  const order = await deps.orders.findById(orderId);
  if (order == null) {
    return failure('Pedido não encontrado');
  }
  if (order.fulfillmentMethod !== 'Shipping') {
    return failure('Este pedido não está marcado para envio');
  }

  const cylinders = await deps.cylinders.findByOrderId(order.orderId);
  if (order.status === 'Open') {
    order.recalculateStatus(cylinders);
  }
  if (order.status !== 'ReadyForPickup') {
    return failure(`Pedido não está pronto para envio. Status atual: ${order.status}`);
  }
  if (cylinders.length === 0) {
    return failure('Pedido sem botijas');
  }

  for (const cylinder of cylinders) {
    if (cylinder.state === 'Delivered') {
      continue;
    }
    try {
      cylinder.markAsDelivered();
    } catch (error) {
      const message = caught(error);
      if (message) {
        return failure(message);
      }
      throw error;
    }
    await deps.history.add(
      createHistoryEntry(cylinder.cylinderId, 'Delivered', {
        details: 'Botija expedida para envio ao cliente',
        orderId: order.orderId,
      }),
    );
  }

  order.recalculateStatus(cylinders);
  try {
    order.markAsShipped();
  } catch (error) {
    const message = caught(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }

  await deps.cylinders.saveChanges();
  await deps.orders.saveChanges();
  await deps.history.saveChanges();
  return success({
    orderId: order.orderId,
    orderStatus: order.status,
    shippedAt: jsonDate(order.shippedAt!),
    totalCylinders: cylinders.length,
  });
}

export { RefillOrder };
