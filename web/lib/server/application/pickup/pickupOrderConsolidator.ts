import { digitsOnly, isNullOrWhiteSpace } from '../../domain/errors';
import type { Guid } from '../../domain/ids';
import { compareInstants, maxInstant, minInstant, type Instant } from '../../domain/instant';

export type PickupCylinderDto = {
  cylinderId: Guid;
  sequentialNumber: number;
  labelToken: string | null;
  state: string;
  occurrenceNotes: string | null;
  isDelivered: boolean;
  /** The cylinder's own order (useful when several orders of one customer were merged). */
  orderId: Guid;
};

export type PickupOrderDto = {
  orderId: Guid;
  customerId: Guid;
  customerName: string;
  customerPhone: string;
  customerPhoneType: string;
  status: string;
  fulfillmentMethod: string;
  refillPaid: boolean;
  shippingPaid: boolean;
  createdAt: Instant;
  readyAt: Instant | null;
  notifiedAt: Instant | null;
  shippedAt: Instant | null;
  needsNotification: boolean;
  totalCylinders: number;
  deliveredCylinders: number;
  cylinders: PickupCylinderDto[];
};

const readyOrCreated = (order: PickupOrderDto): Instant => order.readyAt ?? order.createdAt;
const byReadyAt = (a: PickupOrderDto, b: PickupOrderDto): number => compareInstants(readyOrCreated(a), readyOrCreated(b));

export function normalizePhone(phone: string): string {
  return digitsOnly(phone);
}

export function normalizeFulfillment(fulfillment: string): string {
  return isNullOrWhiteSpace(fulfillment) ? 'Pickup' : fulfillment.trim();
}

/**
 * A customer appears once in Out per fulfillment method. Duplicate ReadyForPickup
 * orders (left over from the old flow) are merged into one card.
 */
export function consolidateByCustomer(orders: Iterable<PickupOrderDto>): PickupOrderDto[] {
  const groups = new Map<string, PickupOrderDto[]>();
  for (const order of orders) {
    const key = JSON.stringify([normalizePhone(order.customerPhone), normalizeFulfillment(order.fulfillmentMethod)]);
    const group = groups.get(key);
    if (group) {
      group.push(order);
    } else {
      groups.set(key, [order]);
    }
  }

  return Array.from(groups.values(), buildConsolidatedOrder).sort(byReadyAt);
}

function buildConsolidatedOrder(group: PickupOrderDto[]): PickupOrderDto {
  const orders = [...group].sort(byReadyAt);
  const primary = orders[0];

  const cylinders = orders
    .flatMap((order) =>
      order.cylinders.map(
        (cylinder): PickupCylinderDto => ({
          cylinderId: cylinder.cylinderId,
          sequentialNumber: cylinder.sequentialNumber,
          labelToken: cylinder.labelToken,
          state: cylinder.state,
          occurrenceNotes: cylinder.occurrenceNotes,
          isDelivered: cylinder.isDelivered,
          orderId: order.orderId,
        }),
      ),
    )
    .sort((a, b) => a.sequentialNumber - b.sequentialNumber);

  const notifiedAts = orders.map((o) => o.notifiedAt);
  const shippedAts = orders.map((o) => o.shippedAt);

  return {
    orderId: primary.orderId,
    customerId: primary.customerId,
    customerName: primary.customerName,
    customerPhone: primary.customerPhone,
    customerPhoneType: primary.customerPhoneType,
    status: primary.status,
    fulfillmentMethod: primary.fulfillmentMethod,
    refillPaid: orders.some((o) => o.refillPaid),
    shippingPaid: orders.some((o) => o.shippingPaid),
    createdAt: minInstant(orders.map((o) => o.createdAt)),
    readyAt: minInstant(orders.map(readyOrCreated)),
    notifiedAt: allSet(notifiedAts) ? maxInstant(notifiedAts) : primary.notifiedAt,
    shippedAt: allSet(shippedAts) ? maxInstant(shippedAts) : primary.shippedAt,
    needsNotification: orders.some((o) => o.needsNotification),
    totalCylinders: cylinders.length,
    deliveredCylinders: cylinders.filter((c) => c.isDelivered).length,
    cylinders,
  };
}

function allSet(values: (Instant | null)[]): values is Instant[] {
  return values.every((value) => value != null);
}
