import { describe, expect, it } from 'vitest';
import { Cylinder } from './cylinder';
import { InvalidOperationError } from './errors';
import { newGuid } from './ids';
import { parseFulfillmentMethod, RefillOrder } from './refillOrder';

function createOpenOrderWithCylinders(count: number): { order: RefillOrder; cylinders: Cylinder[] } {
  const order = RefillOrder.create(newGuid());
  const cylinders: Cylinder[] = [];

  for (let i = 0; i < count; i++) {
    const cylinder = Cylinder.create(i + 1);
    order.addCylinder(cylinder);
    cylinders.push(cylinder);
  }

  return { order, cylinders };
}

describe('RefillOrder.recalculateStatus', () => {
  it('moves the order to ReadyForPickup when the last cylinder becomes ready', () => {
    const { order, cylinders } = createOpenOrderWithCylinders(2);
    cylinders[0].markAsReady();

    order.recalculateStatus(cylinders);
    expect(order.status).toBe('Open');

    cylinders[1].markAsReady();
    order.recalculateStatus(cylinders);

    expect(order.status).toBe('ReadyForPickup');
    expect(order.domainEvents.some((e) => e.type === 'OrderBecameReadyForPickup')).toBe(true);
  });

  it('completes the order when all cylinders are delivered', () => {
    const { order, cylinders } = createOpenOrderWithCylinders(1);
    cylinders[0].markAsReady();
    order.recalculateStatus(cylinders);
    expect(order.status).toBe('ReadyForPickup');

    cylinders[0].markAsDelivered();
    order.recalculateStatus(cylinders);

    expect(order.status).toBe('Completed');
    expect(order.completedAt).not.toBeNull();
  });

  it('reopens the order when an undo makes a cylinder Received again', () => {
    const { order, cylinders } = createOpenOrderWithCylinders(1);
    cylinders[0].markAsReady();
    order.recalculateStatus(cylinders);
    order.markAsNotified();
    expect(order.notifiedAt).not.toBeNull();

    cylinders[0].revertToReceived();
    order.recalculateStatus(cylinders);

    expect(order.status).toBe('Open');
    expect(order.notifiedAt).toBeNull();
  });

  it('does not reopen a completed order when its cylinder is reused', () => {
    const { order, cylinders } = createOpenOrderWithCylinders(1);
    cylinders[0].markAsReady();
    cylinders[0].markAsDelivered();
    order.recalculateStatus(cylinders);
    expect(order.status).toBe('Completed');
    const completedAt = order.completedAt;

    // The cylinder starts another cycle (Received) while the old order stays Completed.
    cylinders[0].receiveForRefill();
    order.recalculateStatus(cylinders);

    expect(order.status).toBe('Completed');
    expect(order.completedAt).toBe(completedAt);
  });

  it('does not change a cancelled order', () => {
    const { order, cylinders } = createOpenOrderWithCylinders(1);
    order.cancel('teste');
    expect(order.status).toBe('Cancelled');

    cylinders[0].markAsReady();
    order.recalculateStatus(cylinders);

    expect(order.status).toBe('Cancelled');
  });

  it("uses the cylinder entity's state, since membership has none", () => {
    const { order, cylinders } = createOpenOrderWithCylinders(1);

    cylinders[0].markAsReady();
    expect(cylinders[0].state).toBe('Ready');
    expect(order.cylinders).toHaveLength(1);

    order.recalculateStatus(cylinders);

    expect(order.status).toBe('ReadyForPickup');
  });
});

describe('RefillOrder.complete', () => {
  it('requires every cylinder entity to be delivered', () => {
    const { order, cylinders } = createOpenOrderWithCylinders(1);
    cylinders[0].markAsReady();
    order.recalculateStatus(cylinders);

    expect(() => order.complete(cylinders)).toThrow(InvalidOperationError);

    cylinders[0].markAsDelivered();
    order.complete(cylinders);

    expect(order.status).toBe('Completed');
  });
});

describe('RefillOrder messages', () => {
  it('keeps the .NET exception messages', () => {
    const { order, cylinders } = createOpenOrderWithCylinders(1);

    expect(() => order.addCylinder(cylinders[0])).toThrow('Cylinder already added to this order');
    expect(() => order.cancel('  ')).toThrow("Cancellation notes cannot be empty (Parameter 'notes')");
    expect(() => order.markAsNotified()).toThrow('Cannot mark order as notified. Current status: Open');
    expect(() => order.markAsShipped()).toThrow('Cannot mark order as shipped when fulfillment method is pickup');

    order.cancel(' cliente desistiu ');
    expect(order.cancellationNotes).toBe('cliente desistiu');
    expect(() => order.cancel('x')).toThrow('Order is already cancelled');
    expect(() => order.addCylinder(Cylinder.create(9))).toThrow('Cannot add cylinder to order. Current status: Cancelled');
  });
});

describe('parseFulfillmentMethod', () => {
  it('accepts names in any case and the numeric values, like Enum.TryParse(ignoreCase)', () => {
    expect(parseFulfillmentMethod('Pickup')).toBe('Pickup');
    expect(parseFulfillmentMethod('shipping')).toBe('Shipping');
    expect(parseFulfillmentMethod(' SHIPPING ')).toBe('Shipping');
    expect(parseFulfillmentMethod('0')).toBe('Pickup');
    expect(parseFulfillmentMethod('1')).toBe('Shipping');
  });

  it('rejects anything else', () => {
    expect(parseFulfillmentMethod('Delivery')).toBeNull();
    expect(parseFulfillmentMethod('')).toBeNull();
    expect(parseFulfillmentMethod(null)).toBeNull();
    expect(parseFulfillmentMethod('7')).toBeNull();
  });
});
