import { describe, expect, it } from 'vitest';
import { newGuid, type Guid } from '../../domain/ids';
import { now, parseInstant } from '../../domain/instant';
import { consolidateByCustomer, type PickupCylinderDto, type PickupOrderDto } from './pickupOrderConsolidator';

function cylinder(sequentialNumber: number, orderId: Guid, state = ''): PickupCylinderDto {
  return {
    cylinderId: newGuid(),
    sequentialNumber,
    labelToken: null,
    state,
    occurrenceNotes: null,
    isDelivered: false,
    orderId,
  };
}

/** Same defaults as a freshly constructed .NET `PickupOrderDto`. */
function order(values: Partial<PickupOrderDto> & Pick<PickupOrderDto, 'createdAt'>): PickupOrderDto {
  return {
    orderId: newGuid(),
    customerId: newGuid(),
    customerName: '',
    customerPhone: '',
    customerPhoneType: '',
    status: '',
    fulfillmentMethod: '',
    refillPaid: false,
    shippingPaid: false,
    readyAt: null,
    notifiedAt: null,
    shippedAt: null,
    needsNotification: false,
    totalCylinders: 0,
    deliveredCylinders: 0,
    cylinders: [],
    ...values,
  };
}

describe('consolidateByCustomer', () => {
  it('merges duplicate ready orders into one card', () => {
    const customerId = newGuid();
    const olderOrderId = newGuid();
    const newerOrderId = newGuid();
    const olderAt = parseInstant('2026-06-05T19:47:00Z');
    const newerAt = parseInstant('2026-09-07T13:20:00Z');

    const orders = [
      order({
        orderId: olderOrderId,
        customerId,
        customerName: 'João Michel',
        customerPhone: '914229090',
        fulfillmentMethod: 'Pickup',
        createdAt: olderAt,
        readyAt: olderAt,
        needsNotification: false,
        cylinders: [cylinder(1188, olderOrderId, 'Ready'), cylinder(1189, olderOrderId, 'Ready')],
      }),
      order({
        orderId: newerOrderId,
        customerId,
        customerName: 'João Michel',
        customerPhone: '914229090',
        fulfillmentMethod: 'Pickup',
        createdAt: newerAt,
        readyAt: newerAt,
        needsNotification: true,
        cylinders: [cylinder(1190, newerOrderId, 'Ready'), cylinder(1191, newerOrderId, 'Ready')],
      }),
    ];

    const consolidated = consolidateByCustomer(orders);

    expect(consolidated).toHaveLength(1);
    const card = consolidated[0];
    expect(card.orderId).toBe(olderOrderId);
    expect(card.totalCylinders).toBe(4);
    expect(card.needsNotification).toBe(true);
    expect(card.readyAt).toBe(olderAt);
    expect(card.cylinders).toHaveLength(4);
    expect(card.cylinders.some((c) => c.orderId === newerOrderId)).toBe(true);
    expect(card.cylinders.map((c) => c.sequentialNumber)).toEqual([1188, 1189, 1190, 1191]);
  });

  it('merges orders whose phones differ only in formatting, across customer ids', () => {
    const orders = [
      order({ customerPhone: '914229090', fulfillmentMethod: 'Pickup', createdAt: now(), cylinders: [cylinder(1, newGuid())] }),
      order({ customerPhone: '914 229 090', fulfillmentMethod: 'Pickup', createdAt: now(), cylinders: [cylinder(2, newGuid())] }),
    ];

    const consolidated = consolidateByCustomer(orders);

    expect(consolidated).toHaveLength(1);
    expect(consolidated[0].totalCylinders).toBe(2);
  });

  // Grouping keeps every digit, so a 351 prefix makes a different phone. Production
  // behaves this way and the migration keeps it.
  it('keeps a 351-prefixed phone apart from the same 9-digit phone', () => {
    const olderOrderId = newGuid();
    const newerOrderId = newGuid();

    const orders = [
      order({
        orderId: olderOrderId,
        customerName: 'João Michel',
        customerPhone: '914229090',
        fulfillmentMethod: 'Pickup',
        createdAt: parseInstant('2026-06-05T19:47:00Z'),
        readyAt: parseInstant('2026-06-05T19:47:00Z'),
        cylinders: [cylinder(1188, olderOrderId, 'Ready')],
      }),
      order({
        orderId: newerOrderId,
        customerName: 'João Michel',
        customerPhone: '+351 914 229 090',
        fulfillmentMethod: 'Pickup',
        createdAt: parseInstant('2026-09-07T13:20:00Z'),
        readyAt: parseInstant('2026-09-07T13:20:00Z'),
        cylinders: [cylinder(1190, newerOrderId, 'Ready')],
      }),
    ];

    const consolidated = consolidateByCustomer(orders);

    expect(consolidated).toHaveLength(2);
    expect(consolidated.map((card) => card.totalCylinders)).toEqual([1, 1]);
  });

  it('keeps separate cards for different fulfillment methods', () => {
    const customerId = newGuid();

    const orders = [
      order({
        customerId,
        customerName: 'Cliente',
        fulfillmentMethod: 'Pickup',
        createdAt: now(),
        cylinders: [cylinder(1, newGuid())],
      }),
      order({
        customerId,
        customerName: 'Cliente',
        fulfillmentMethod: 'Shipping',
        createdAt: now(),
        cylinders: [cylinder(2, newGuid())],
      }),
    ];

    expect(consolidateByCustomer(orders)).toHaveLength(2);
  });

  it('takes the latest notification only when every merged order was notified', () => {
    const phone = '914229090';
    const first = parseInstant('2026-06-05T10:00:00Z');
    const second = parseInstant('2026-06-06T10:00:00Z');

    const allNotified = consolidateByCustomer([
      order({ customerPhone: phone, createdAt: first, notifiedAt: first }),
      order({ customerPhone: phone, createdAt: second, notifiedAt: second }),
    ]);
    expect(allNotified[0].notifiedAt).toBe(second);

    const someNotified = consolidateByCustomer([
      order({ customerPhone: phone, createdAt: first, notifiedAt: first }),
      order({ customerPhone: phone, createdAt: second }),
    ]);
    expect(someNotified[0].notifiedAt).toBe(first);
  });
});
