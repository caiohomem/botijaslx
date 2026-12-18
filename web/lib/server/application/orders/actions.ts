import { Cylinder } from '../../domain/cylinder';
import { createHistoryEntry } from '../../domain/cylinderHistoryEntry';
import { ArgumentError, InvalidOperationError } from '../../domain/errors';
import { sameGuid, type Guid } from '../../domain/ids';
import { compareInstants } from '../../domain/instant';
import { parseFulfillmentMethod, RefillOrder, type FulfillmentMethod } from '../../domain/refillOrder';
import type { CustomerRepository, CylinderHistoryRepository, CylinderRepository, RefillOrderRepository } from '../../domain/repositories';
import { failure, success, type Result } from '../result';
import { toCylinderDto, type CylinderDto } from './dto';
import { toOrderDto, type OrderDto } from './orderDto';
import { findCylinderByScan } from './scan';

const RECEIVED = 'Botija recebida para enchimento';

type OrderDeps = {
  orders: RefillOrderRepository;
  cylinders: CylinderRepository;
  history: CylinderHistoryRepository;
  customers: CustomerRepository;
};

function caught(error: unknown): string | null {
  if (error instanceof InvalidOperationError || error instanceof ArgumentError) {
    return error.message;
  }
  return null;
}

export async function createOrder(
  command: { customerId: Guid; fulfillmentMethod?: string | null; refillPaid?: boolean; shippingPaid?: boolean },
  deps: Pick<OrderDeps, 'orders' | 'customers'>,
): Promise<Result<OrderDto>> {
  const fulfillmentMethod = parseFulfillmentMethod(command.fulfillmentMethod ?? 'Pickup');
  if (fulfillmentMethod == null) {
    return failure('Fulfillment method inválido');
  }

  const customer = await deps.customers.findById(command.customerId);
  if (customer == null) {
    return failure('Customer not found');
  }

  const openOrders = await deps.orders.findOpenOrdersByCustomer(command.customerId);
  let order =
    openOrders
      .filter((candidate) => candidate.fulfillmentMethod === fulfillmentMethod)
      .sort((a, b) => compareInstants(b.createdAt, a.createdAt))[0] ?? null;

  const refillPaid = command.refillPaid ?? false;
  const shippingPaid = command.shippingPaid ?? false;
  if (order == null) {
    order = RefillOrder.create(command.customerId, fulfillmentMethod, refillPaid, shippingPaid);
    await deps.orders.add(order);
  } else {
    order.updateFulfillmentDetails(fulfillmentMethod, order.refillPaid || refillPaid, order.shippingPaid || shippingPaid);
  }

  await deps.orders.saveChanges();
  return success(toOrderDto(order));
}

async function receiveExisting(
  cylinderId: Guid,
  deps: Pick<OrderDeps, 'cylinders'>,
): Promise<Result<Cylinder>> {
  const cylinder = await deps.cylinders.findById(cylinderId);
  if (cylinder == null) {
    return failure('Cylinder not found');
  }
  if ((await deps.cylinders.findInOpenOrder(cylinder.cylinderId)) != null) {
    return failure('Cylinder is already in another open order');
  }
  try {
    cylinder.receiveForRefill();
  } catch (error) {
    const message = caught(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }
  return success(cylinder);
}

export async function addCylinderToOrder(
  command: { orderId: Guid; cylinderId: Guid | null },
  deps: Pick<OrderDeps, 'orders' | 'cylinders' | 'history'>,
): Promise<Result<CylinderDto>> {
  const order = await deps.orders.findById(command.orderId);
  if (order == null) {
    return failure('Order not found');
  }

  let cylinder: Cylinder;
  if (command.cylinderId != null) {
    const received = await receiveExisting(command.cylinderId, deps);
    if (!received.ok) {
      return received;
    }
    cylinder = received.value;
  } else {
    cylinder = Cylinder.create(0);
    await deps.cylinders.add(cylinder);
  }

  order.addCylinder(cylinder);
  await deps.history.add(createHistoryEntry(cylinder.cylinderId, 'Received', { details: RECEIVED, orderId: order.orderId }));
  await deps.orders.saveChanges();
  await deps.cylinders.saveChanges();
  await deps.history.saveChanges();
  return success(toCylinderDto(cylinder));
}

export async function addCylindersBatch(
  command: { orderId: Guid; quantity: number },
  deps: Pick<OrderDeps, 'orders' | 'cylinders' | 'history'>,
): Promise<Result<CylinderDto[]>> {
  const order = await deps.orders.findById(command.orderId);
  if (order == null) {
    return failure('Order not found');
  }
  if (command.quantity < 1) {
    return failure('Quantity must be at least 1');
  }

  const added: CylinderDto[] = [];
  for (let i = 0; i < command.quantity; i++) {
    const cylinder = Cylinder.create(0);
    await deps.cylinders.add(cylinder);
    order.addCylinder(cylinder);
    await deps.history.add(createHistoryEntry(cylinder.cylinderId, 'Received', { details: RECEIVED, orderId: order.orderId }));
    added.push(toCylinderDto(cylinder));
  }

  await deps.orders.saveChanges();
  await deps.cylinders.saveChanges();
  await deps.history.saveChanges();
  return success(added);
}

export async function scanCylinderToOrder(
  command: { orderId: Guid; qrToken: string },
  deps: Pick<OrderDeps, 'orders' | 'cylinders' | 'history'>,
): Promise<Result<CylinderDto>> {
  const order = await deps.orders.findById(command.orderId);
  if (order == null) {
    return failure('Order not found');
  }

  const cylinder = await findCylinderByScan(command.qrToken, deps.cylinders);
  if (cylinder == null) {
    return failure('Botija não encontrada');
  }
  if ((await deps.cylinders.findInOpenOrder(cylinder.cylinderId)) != null) {
    return failure('Cylinder is already in another open order');
  }
  try {
    cylinder.receiveForRefill();
  } catch (error) {
    const message = caught(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }

  order.addCylinder(cylinder);
  await deps.history.add(createHistoryEntry(cylinder.cylinderId, 'Received', { details: RECEIVED, orderId: order.orderId }));
  await deps.orders.saveChanges();
  await deps.cylinders.saveChanges();
  await deps.history.saveChanges();
  return success(toCylinderDto(cylinder));
}

export async function cancelOrder(
  command: { orderId: Guid; notes: string },
  deps: Pick<OrderDeps, 'orders' | 'cylinders' | 'history'>,
): Promise<Result<OrderDto>> {
  const order = await deps.orders.findById(command.orderId);
  if (order == null) {
    return failure('Pedido não encontrado');
  }

  try {
    order.cancel(command.notes);
  } catch (error) {
    const message = caught(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }

  for (const cylinder of await deps.cylinders.findByOrderId(order.orderId)) {
    cylinder.markAsReturnedAfterCancellation();
    await deps.history.add(
      createHistoryEntry(cylinder.cylinderId, 'OrderCancelled', {
        details: `Pedido cancelado: ${order.cancellationNotes}`,
        orderId: order.orderId,
      }),
    );
  }

  await deps.orders.saveChanges();
  await deps.cylinders.saveChanges();
  await deps.history.saveChanges();
  return success(toOrderDto(order));
}

export type { FulfillmentMethod };
