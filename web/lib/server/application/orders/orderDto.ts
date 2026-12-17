import { jsonDate, type Instant } from '../../domain/instant';
import type { RefillOrder } from '../../domain/refillOrder';

export type OrderDto = {
  orderId: string;
  customerId: string;
  status: string;
  fulfillmentMethod: string;
  refillPaid: boolean;
  shippingPaid: boolean;
  createdAt: string;
  completedAt: string | null;
  shippedAt: string | null;
  cancelledAt: string | null;
  cancellationNotes: string | null;
  cylinderCount: number;
};

const dateOrNull = (value: Instant | null) => (value == null ? null : jsonDate(value));

export function toOrderDto(order: RefillOrder): OrderDto {
  return {
    orderId: order.orderId,
    customerId: order.customerId,
    status: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    refillPaid: order.refillPaid,
    shippingPaid: order.shippingPaid,
    createdAt: jsonDate(order.createdAt),
    completedAt: dateOrNull(order.completedAt),
    shippedAt: dateOrNull(order.shippedAt),
    cancelledAt: dateOrNull(order.cancelledAt),
    cancellationNotes: order.cancellationNotes,
    cylinderCount: order.cylinders.length,
  };
}
