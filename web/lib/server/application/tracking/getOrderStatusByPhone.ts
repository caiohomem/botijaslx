import { compareInstants, jsonDate, type Instant } from '../../domain/instant';
import type { RefillOrderStatus } from '../../domain/refillOrder';
import type {
  CustomerRepository,
  CylinderHistoryRepository,
  CylinderRepository,
  RefillOrderRepository,
} from '../../domain/repositories';
import { resolveOrderCylinderState } from '../../domain/services/orderCylinderStateResolver';
import { PhoneNumber } from '../../domain/valueObjects';
import { argumentMessage } from '../customers/customerDto';
import { failure, success, type Result } from '../result';

export type TrackingOrderDto = {
  status: RefillOrderStatus;
  fulfillmentMethod: string;
  createdAt: string;
  readyAt: string | null;
  completedAt: string | null;
  shippedAt: string | null;
  cancelledAt: string | null;
  totalCylinders: number;
  receivedCylinders: number;
  readyCylinders: number;
  problemCylinders: number;
  deliveredCylinders: number;
};

export type TrackingResultDto = {
  customerName: string | null;
  orders: TrackingOrderDto[];
};

const dateOrNull = (instant: Instant | null) => (instant == null ? null : jsonDate(instant));

/** Ready orders first, then open, completed and cancelled. */
function statusPriority(status: string): number {
  switch (status) {
    case 'ReadyForPickup':
      return 0;
    case 'Open':
      return 1;
    case 'Completed':
      return 2;
    case 'Cancelled':
      return 3;
    default:
      return 4;
  }
}

/**
 * Public self-service lookup. An unknown phone gets the same empty answer as a customer
 * with no orders, so the response does not reveal whether the number exists.
 */
export async function getOrderStatusByPhone(
  phoneText: string,
  deps: {
    customers: CustomerRepository;
    orders: RefillOrderRepository;
    cylinders: CylinderRepository;
    history: CylinderHistoryRepository;
  },
): Promise<Result<TrackingResultDto>> {
  let phone: PhoneNumber;
  try {
    phone = PhoneNumber.create(phoneText);
  } catch (error) {
    const message = argumentMessage(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }

  const customer = await deps.customers.findByPhone(phone);
  if (customer == null) {
    return success({ customerName: null, orders: [] });
  }

  const orders = (await deps.orders.findAllByCustomer(customer.customerId)).slice(0, 20);
  const readyAtByOrder = await deps.orders.getReadyAtByOrder();

  const built: { dto: TrackingOrderDto; createdAt: Instant }[] = [];
  for (const order of orders) {
    const cylinders = await deps.cylinders.findByOrderId(order.orderId);
    const states: string[] = [];
    for (const cylinder of cylinders) {
      const history = await deps.history.getByCylinderId(cylinder.cylinderId);
      states.push(resolveOrderCylinderState(order.status, cylinder.state, history, order.orderId));
    }

    built.push({
      createdAt: order.createdAt,
      dto: {
      status: order.status,
      fulfillmentMethod: order.fulfillmentMethod,
      createdAt: jsonDate(order.createdAt),
      readyAt: dateOrNull(readyAtByOrder.get(order.orderId.toLowerCase()) ?? null),
      completedAt: dateOrNull(order.completedAt),
      shippedAt: dateOrNull(order.shippedAt),
      cancelledAt: dateOrNull(order.cancelledAt),
      totalCylinders: cylinders.length,
      receivedCylinders: states.filter((state) => state === 'Received').length,
      readyCylinders: states.filter((state) => state === 'Ready').length,
      problemCylinders: states.filter((state) => state === 'Problem').length,
      deliveredCylinders: states.filter((state) => state === 'Delivered').length,
    },
    });
  }

  const orderDtos = built
    .sort((a, b) => statusPriority(a.dto.status) - statusPriority(b.dto.status) || compareInstants(b.createdAt, a.createdAt))
    .map((entry) => entry.dto);

  return success({ customerName: customer.name, orders: orderDtos });
}
