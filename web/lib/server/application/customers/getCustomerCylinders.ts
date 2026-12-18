import type { Cylinder } from '../../domain/cylinder';
import type { CylinderHistoryEntry } from '../../domain/cylinderHistoryEntry';
import { sameGuid, type Guid } from '../../domain/ids';
import { jsonDate } from '../../domain/instant';
import type { RefillOrder } from '../../domain/refillOrder';
import type {
  CurrentCylinderOrderInfo,
  CustomerRepository,
  CylinderHistoryRepository,
  CylinderRepository,
  RefillOrderRepository,
} from '../../domain/repositories';
import { resolveOrderCylinderState } from '../../domain/services/orderCylinderStateResolver';
import { failure, success, type Result } from '../result';

export type CustomerCylinderHistoryItemDto = {
  id: Guid;
  eventType: string;
  details: string | null;
  timestamp: string;
};

export type CustomerCylinderDto = {
  cylinderId: Guid;
  sequentialNumber: number;
  labelToken: string | null;
  state: string;
  createdAt: string;
  orderId: Guid;
  orderStatus: string;
  fulfillmentMethod: string;
  refillPaid: boolean;
  shippingPaid: boolean;
  orderCreatedAt: string;
  orderCompletedAt: string | null;
  orderCancelledAt: string | null;
  orderCancellationNotes: string | null;
  history: CustomerCylinderHistoryItemDto[];
};

export type CustomerOrderDto = {
  orderId: Guid;
  status: string;
  fulfillmentMethod: string;
  refillPaid: boolean;
  shippingPaid: boolean;
  createdAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  cancellationNotes: string | null;
  cylinders: CustomerCylinderDto[];
};

export type CustomerCylindersDto = {
  customerId: Guid;
  name: string;
  phone: string;
  phoneType: string;
  cylinders: CustomerCylinderDto[];
  orders: CustomerOrderDto[];
};

function historyFor(entries: CylinderHistoryEntry[] | undefined, orderId: Guid): CustomerCylinderHistoryItemDto[] {
  return (entries ?? [])
    .filter((entry) => sameGuid(entry.orderId, orderId))
    .map((entry) => ({
      id: entry.id,
      eventType: entry.eventType,
      details: entry.details,
      timestamp: jsonDate(entry.timestamp),
    }));
}

function fromCurrent(
  cylinder: Cylinder,
  current: CurrentCylinderOrderInfo,
  history: CylinderHistoryEntry[] | undefined,
): CustomerCylinderDto {
  return {
    cylinderId: cylinder.cylinderId,
    sequentialNumber: cylinder.sequentialNumber,
    labelToken: cylinder.labelToken?.value ?? null,
    state: cylinder.state,
    createdAt: jsonDate(cylinder.createdAt),
    orderId: current.orderId,
    orderStatus: current.orderStatus,
    fulfillmentMethod: current.fulfillmentMethod,
    refillPaid: current.refillPaid,
    shippingPaid: current.shippingPaid,
    orderCreatedAt: jsonDate(current.orderCreatedAt),
    orderCompletedAt: current.completedAt == null ? null : jsonDate(current.completedAt),
    orderCancelledAt: current.cancelledAt == null ? null : jsonDate(current.cancelledAt),
    orderCancellationNotes: current.cancellationNotes,
    history: historyFor(history, current.orderId),
  };
}

function fromOrder(
  cylinder: Cylinder,
  order: RefillOrder,
  history: CylinderHistoryEntry[],
): CustomerCylinderDto {
  return {
    cylinderId: cylinder.cylinderId,
    sequentialNumber: cylinder.sequentialNumber,
    labelToken: cylinder.labelToken?.value ?? null,
    state: resolveOrderCylinderState(order.status, cylinder.state, history, order.orderId),
    createdAt: jsonDate(cylinder.createdAt),
    orderId: order.orderId,
    orderStatus: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    refillPaid: order.refillPaid,
    shippingPaid: order.shippingPaid,
    orderCreatedAt: jsonDate(order.createdAt),
    orderCompletedAt: order.completedAt == null ? null : jsonDate(order.completedAt),
    orderCancelledAt: order.cancelledAt == null ? null : jsonDate(order.cancelledAt),
    orderCancellationNotes: order.cancellationNotes,
    history: historyFor(history, order.orderId),
  };
}

export async function getCustomerCylinders(
  customerId: Guid,
  repos: {
    customers: CustomerRepository;
    cylinders: CylinderRepository;
    orders: RefillOrderRepository;
    history: CylinderHistoryRepository;
  },
): Promise<Result<CustomerCylindersDto>> {
  const customer = await repos.customers.findById(customerId);
  if (customer == null) {
    return failure('Cliente não encontrado');
  }

  const cylinders = (await repos.cylinders.findByCustomerId(customerId)).sort(
    (a, b) => a.sequentialNumber - b.sequentialNumber,
  );
  const allOrders = await repos.orders.findAllByCustomer(customerId);
  const currentByCylinder = new Map(
    (await repos.orders.findCurrentCylinderOrdersByCustomer(customerId)).map((info) => [
      info.cylinderId.toLowerCase(),
      info,
    ]),
  );

  const historyByCylinder = new Map<string, CylinderHistoryEntry[]>();
  for (const cylinder of cylinders) {
    historyByCylinder.set(cylinder.cylinderId.toLowerCase(), await repos.history.getByCylinderId(cylinder.cylinderId));
  }

  const cylinderDtos: CustomerCylinderDto[] = [];
  for (const cylinder of cylinders) {
    const current = currentByCylinder.get(cylinder.cylinderId.toLowerCase());
    if (current == null) {
      continue;
    }
    cylinderDtos.push(fromCurrent(cylinder, current, historyByCylinder.get(cylinder.cylinderId.toLowerCase())));
  }

  const cylindersById = new Map(cylinders.map((cylinder) => [cylinder.cylinderId.toLowerCase(), cylinder]));
  const orders = allOrders.map((order) => ({
    orderId: order.orderId,
    status: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    refillPaid: order.refillPaid,
    shippingPaid: order.shippingPaid,
    createdAt: jsonDate(order.createdAt),
    completedAt: order.completedAt == null ? null : jsonDate(order.completedAt),
    cancelledAt: order.cancelledAt == null ? null : jsonDate(order.cancelledAt),
    cancellationNotes: order.cancellationNotes,
    cylinders: order.cylinders
      .map((ref) => {
        const cylinder = cylindersById.get(ref.cylinderId.toLowerCase());
        return cylinder == null
          ? null
          : fromOrder(cylinder, order, historyByCylinder.get(cylinder.cylinderId.toLowerCase()) ?? []);
      })
      .filter((dto): dto is CustomerCylinderDto => dto != null)
      .sort((a, b) => a.sequentialNumber - b.sequentialNumber),
  }));

  return success({
    customerId: customer.customerId,
    name: customer.name,
    phone: customer.phone.value,
    phoneType: customer.phoneType,
    cylinders: cylinderDtos,
    orders,
  });
}
