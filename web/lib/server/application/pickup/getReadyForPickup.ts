import { jsonDate } from '../../domain/instant';
import { RefillOrder } from '../../domain/refillOrder';
import type { CustomerRepository, CylinderRepository, RefillOrderRepository } from '../../domain/repositories';
import { consolidateByCustomer, type PickupOrderDto } from './pickupOrderConsolidator';

export async function getReadyForPickup(
  search: string | null,
  deps: { orders: RefillOrderRepository; cylinders: CylinderRepository; customers: CustomerRepository },
) {
  const orders = await deps.orders.findReadyForPickup(null);
  const readyAtByOrder = await deps.orders.getReadyAtByOrder();
  const result: PickupOrderDto[] = [];

  for (const order of orders) {
    const customer = await deps.customers.findById(order.customerId);
    if (customer == null) {
      continue;
    }

    if (search != null && search.trim() !== '') {
      const term = search.toLowerCase();
      if (!customer.name.toLowerCase().includes(term) && !customer.phone.value.includes(term)) {
        continue;
      }
    }

    const cylinders = await deps.cylinders.findByOrderId(order.orderId);
    const allDelivered = cylinders.length > 0 && cylinders.every((cylinder) => cylinder.state === 'Delivered');
    const allReady = cylinders.length > 0 && cylinders.every((cylinder) => RefillOrder.isCylinderReadyForPickup(cylinder.state));
    if ((order.status === 'Open' && allReady) || (order.status === 'ReadyForPickup' && allDelivered)) {
      order.recalculateStatus(cylinders);
      await deps.orders.saveChanges();
      const status = order.status as string;
      if (status === 'Completed' || status === 'Cancelled') {
        continue;
      }
    }

    result.push({
      orderId: order.orderId,
      customerId: order.customerId,
      customerName: customer.name,
      customerPhone: customer.phone.value,
      customerPhoneType: customer.phoneType,
      status: order.status,
      fulfillmentMethod: order.fulfillmentMethod,
      refillPaid: order.refillPaid,
      shippingPaid: order.shippingPaid,
      createdAt: order.createdAt,
      readyAt: readyAtByOrder.get(order.orderId.toLowerCase()) ?? null,
      notifiedAt: order.notifiedAt,
      shippedAt: order.shippedAt,
      needsNotification: order.needsNotification,
      totalCylinders: cylinders.length,
      deliveredCylinders: cylinders.filter((cylinder) => cylinder.state === 'Delivered').length,
      cylinders: cylinders.map((cylinder) => ({
        cylinderId: cylinder.cylinderId,
        sequentialNumber: cylinder.sequentialNumber,
        labelToken: cylinder.labelToken?.value ?? null,
        state: cylinder.state,
        occurrenceNotes: cylinder.occurrenceNotes,
        isDelivered: cylinder.state === 'Delivered',
        orderId: order.orderId,
      })),
    });
  }

  return consolidateByCustomer(result).map(withJsonDates);
}

export type ReadyForPickupOrder = ReturnType<typeof withJsonDates>;

function withJsonDates(order: PickupOrderDto) {
  return {
    ...order,
    createdAt: jsonDate(order.createdAt),
    readyAt: order.readyAt == null ? null : jsonDate(order.readyAt),
    notifiedAt: order.notifiedAt == null ? null : jsonDate(order.notifiedAt),
    shippedAt: order.shippedAt == null ? null : jsonDate(order.shippedAt),
  };
}
