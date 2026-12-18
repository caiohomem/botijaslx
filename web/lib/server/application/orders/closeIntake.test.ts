import { describe, expect, it } from 'vitest';
import { Customer } from '../../domain/customer';
import { Cylinder } from '../../domain/cylinder';
import type { CylinderHistoryEntry } from '../../domain/cylinderHistoryEntry';
import { newGuid, sameGuid, type Guid } from '../../domain/ids';
import { RefillOrder } from '../../domain/refillOrder';
import type {
  CustomerRepository,
  CylinderHistoryRepository,
  CylinderRepository,
  RefillOrderRepository,
} from '../../domain/repositories';
import { PhoneNumber } from '../../domain/valueObjects';
import { closeIntake, type CloseIntakeCommand } from './closeIntake';

const notImplemented = (): never => {
  throw new Error('Not implemented');
};

class FakeOrderRepository implements RefillOrderRepository {
  private readonly orders = new Map<Guid, RefillOrder>();

  get all(): RefillOrder[] {
    return [...this.orders.values()];
  }

  seed(order: RefillOrder): void {
    this.orders.set(order.orderId, order);
  }

  add = async (order: RefillOrder) => this.seed(order);
  delete = async (order: RefillOrder) => void this.orders.delete(order.orderId);
  findById = async (orderId: Guid) => this.orders.get(orderId) ?? null;
  findOpenOrdersByCustomer = async (customerId: Guid) =>
    this.all.filter((o) => sameGuid(o.customerId, customerId) && o.status === 'Open');
  findByCylinderId = async (cylinderId: Guid) => this.all.find((o) => o.hasCylinder(cylinderId)) ?? null;
  findCurrentCylinderOrdersByCustomer = notImplemented;
  findAllByCustomer = notImplemented;
  findReadyForPickup = notImplemented;
  getReadyAtByOrder = notImplemented;
  saveChanges = async () => {};
  executeLocked = (_orderId: Guid, action: () => Promise<void>) => action();
}

class FakeCylinderRepository implements CylinderRepository {
  private readonly cylinders = new Map<Guid, Cylinder>();
  private nextSequential = 100;

  constructor(private readonly ordersSource: () => RefillOrder[]) {}

  seed(cylinder: Cylinder): void {
    this.cylinders.set(cylinder.cylinderId, cylinder);
  }

  add = async (cylinder: Cylinder) => {
    if (cylinder.sequentialNumber === 0) {
      cylinder.assignSequentialNumber(this.nextSequential++);
    }
    this.seed(cylinder);
  };
  findById = async (cylinderId: Guid) => this.cylinders.get(cylinderId) ?? null;
  findByLabelToken = async (labelToken: { value: string }) =>
    [...this.cylinders.values()].find((c) => c.labelToken?.value === labelToken.value) ?? null;
  findOpenOrderId = async (cylinderId: Guid) =>
    this.ordersSource().find((o) => o.status === 'Open' && o.hasCylinder(cylinderId))?.orderId ?? null;
  findByOrderId = async (orderId: Guid) => {
    const order = this.ordersSource().find((o) => sameGuid(o.orderId, orderId));
    if (order == null) {
      return [];
    }
    return order.cylinders
      .map((ref) => this.cylinders.get(ref.cylinderId))
      .filter((c): c is Cylinder => c != null);
  };
  countPendingByCustomer = async () => 0;
  countReadyForPickupByCustomer = async () => 0;
  findBySequentialNumber = async (sequentialNumber: number) =>
    [...this.cylinders.values()].find((c) => c.sequentialNumber === sequentialNumber) ?? null;
  findInOpenOrder = notImplemented;
  findByCustomerId = notImplemented;
  getProblemCylinders = notImplemented;
  getFillingQueue = notImplemented;
  delete = async (cylinder: Cylinder) => void this.cylinders.delete(cylinder.cylinderId);
  saveChanges = async () => {};
}

class FakeHistoryRepository implements CylinderHistoryRepository {
  readonly entries: CylinderHistoryEntry[] = [];

  add = async (entry: CylinderHistoryEntry) => void this.entries.push(entry);
  findById = async (id: Guid) => this.entries.find((e) => e.id === id) ?? null;
  getByCylinderId = async (cylinderId: Guid) => this.entries.filter((e) => e.cylinderId === cylinderId);
  getLatestByCylinderId = async (cylinderId: Guid) =>
    this.entries.filter((e) => e.cylinderId === cylinderId).at(-1) ?? null;
  saveChanges = async () => {};
}

function fakeCustomerRepository(customer: Customer): CustomerRepository {
  return {
    findById: async (customerId) => (sameGuid(customerId, customer.customerId) ? customer : null),
    findByPhone: notImplemented,
    search: notImplemented,
    add: notImplemented,
    update: notImplemented,
    delete: notImplemented,
    saveChanges: async () => {},
  };
}

class Fixture {
  readonly customer = Customer.create('Tiago', PhoneNumber.create('912552003'), 'PT');
  readonly orders = new FakeOrderRepository();
  readonly cylinders = new FakeCylinderRepository(() => this.orders.all);
  readonly history = new FakeHistoryRepository();
  private readonly customers = fakeCustomerRepository(this.customer);

  handle(command: Omit<CloseIntakeCommand, 'customerId'>) {
    return closeIntake(
      { customerId: this.customer.customerId, ...command },
      { orders: this.orders, cylinders: this.cylinders, history: this.history, customers: this.customers },
    );
  }

  addDeliveredCylinder(sequentialNumber: number): Cylinder {
    const cylinder = Cylinder.create(sequentialNumber);
    cylinder.markAsReady();
    cylinder.markAsDelivered();
    this.cylinders.seed(cylinder);
    return cylinder;
  }
}

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!result.ok) {
    throw new Error(`Expected success, got: ${result.error}`);
  }
  return result.value;
}

describe('closeIntake', () => {
  it('accepts existing and new cylinders in the same order', async () => {
    const fixture = new Fixture();
    const existing = fixture.addDeliveredCylinder(1);
    const alsoExisting = fixture.addDeliveredCylinder(2);
    const third = fixture.addDeliveredCylinder(3);

    const value = unwrap(
      await fixture.handle({
        fulfillmentMethod: 'Pickup',
        refillPaid: false,
        shippingPaid: false,
        existingCylinderIds: [existing.cylinderId, alsoExisting.cylinderId, third.cylinderId],
        newCylinderCount: 1,
      }),
    );

    expect(value.cylinderCount).toBe(4);
    expect(value.addedCylinders).toHaveLength(4);
    expect(value.reusedExistingOrder).toBe(false);
    for (const cylinder of value.addedCylinders) {
      expect(cylinder.state).toBe('Received');
    }
  });

  it('assigns a label to new cylinders', async () => {
    const fixture = new Fixture();

    const value = unwrap(await fixture.handle({ newCylinderCount: 2 }));

    for (const cylinder of value.addedCylinders) {
      expect(cylinder.labelToken?.trim()).toBeTruthy();
    }
    expect(new Set(value.addedCylinders.map((c) => c.labelToken)).size).toBe(2);
    expect(value.addedCylinders[0].labelToken).toBe(`${value.orderId.toUpperCase()}-100`);
  });

  it('reuses the open order so a visit stays in one order', async () => {
    const fixture = new Fixture();
    const existing = fixture.addDeliveredCylinder(1);

    const first = unwrap(await fixture.handle({ existingCylinderIds: [existing.cylinderId] }));
    const second = unwrap(await fixture.handle({ newCylinderCount: 1 }));

    expect(second.reusedExistingOrder).toBe(true);
    expect(second.orderId).toBe(first.orderId);
    expect(second.cylinderCount).toBe(2);
  });

  it('keeps a shipping intake separate from the pickup order', async () => {
    const fixture = new Fixture();

    const pickup = unwrap(await fixture.handle({ fulfillmentMethod: 'Pickup', newCylinderCount: 1 }));
    const shipping = unwrap(await fixture.handle({ fulfillmentMethod: 'Shipping', newCylinderCount: 1 }));

    expect(shipping.reusedExistingOrder).toBe(false);
    expect(shipping.orderId).not.toBe(pickup.orderId);
  });

  it("rejects a cylinder in another customer's open order", async () => {
    const fixture = new Fixture();
    const existing = fixture.addDeliveredCylinder(1);
    const otherOrder = RefillOrder.create(newGuid());
    otherOrder.addCylinder(existing);
    fixture.orders.seed(otherOrder);

    const result = await fixture.handle({ existingCylinderIds: [existing.cylinderId] });

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('outro pedido aberto');
  });

  it('promotes a finished open order instead of appending the new visit', async () => {
    const fixture = new Fixture();
    const first = unwrap(await fixture.handle({ newCylinderCount: 2 }));

    const [stuckOrder] = fixture.orders.all;
    for (const cylinder of await fixture.cylinders.findByOrderId(stuckOrder.orderId)) {
      cylinder.markAsReady();
    }

    expect(stuckOrder.status).toBe('Open');

    const second = unwrap(await fixture.handle({ newCylinderCount: 1 }));

    expect(second.reusedExistingOrder).toBe(false);
    expect(second.orderId).not.toBe(first.orderId);
    expect(stuckOrder.status).toBe('ReadyForPickup');
    expect(second.cylinderCount).toBe(1);
    expect(fixture.orders.all).toHaveLength(2);
  });

  it('records the missed exit when ready cylinders come back', async () => {
    const fixture = new Fixture();
    unwrap(await fixture.handle({ newCylinderCount: 4 }));

    const [previousOrder] = fixture.orders.all;
    const stuck = await fixture.cylinders.findByOrderId(previousOrder.orderId);
    for (const cylinder of stuck) {
      cylinder.markAsReady();
    }

    const second = unwrap(await fixture.handle({ existingCylinderIds: stuck.map((c) => c.cylinderId) }));

    expect(second.reusedExistingOrder).toBe(false);
    expect(second.orderId).not.toBe(previousOrder.orderId);
    expect(previousOrder.status).toBe('Completed');
    expect(previousOrder.cylinders).toHaveLength(4);
    expect(second.cylinderCount).toBe(4);
    for (const cylinder of second.addedCylinders) {
      expect(cylinder.state).toBe('Received');
    }
    expect(fixture.history.entries.filter((e) => e.eventType === 'Delivered')).toHaveLength(4);
    expect(
      fixture.history.entries.some((e) => e.eventType === 'Delivered' && e.orderId === previousOrder.orderId),
    ).toBe(true);
  });

  it('records the missed exit when the order was already ReadyForPickup', async () => {
    const fixture = new Fixture();
    unwrap(await fixture.handle({ newCylinderCount: 2 }));

    const [previousOrder] = fixture.orders.all;
    const stuck = await fixture.cylinders.findByOrderId(previousOrder.orderId);
    for (const cylinder of stuck) {
      cylinder.markAsReady();
    }

    previousOrder.recalculateStatus(stuck);
    expect(previousOrder.status).toBe('ReadyForPickup');

    const second = unwrap(await fixture.handle({ existingCylinderIds: stuck.map((c) => c.cylinderId) }));

    expect(previousOrder.status).toBe('Completed');
    expect(second.orderId).not.toBe(previousOrder.orderId);
    for (const cylinder of second.addedCylinders) {
      expect(cylinder.state).toBe('Received');
    }
  });

  it('takes back ready cylinders that share an order with a new visit', async () => {
    const fixture = new Fixture();
    unwrap(await fixture.handle({ newCylinderCount: 1 }));

    const [order] = fixture.orders.all;
    const readyA = Cylinder.create(1115);
    const readyB = Cylinder.create(1116);
    readyA.markAsReady();
    readyB.markAsReady();
    fixture.cylinders.seed(readyA);
    fixture.cylinders.seed(readyB);
    order.addCylinder(readyA);
    order.addCylinder(readyB);

    const second = unwrap(await fixture.handle({ existingCylinderIds: [readyA.cylinderId, readyB.cylinderId] }));

    expect(second.reusedExistingOrder).toBe(true);
    expect(second.orderId).toBe(order.orderId);
    expect(order.status).toBe('Open');
    expect(second.cylinderCount).toBe(3);
    for (const cylinder of second.cylinders) {
      expect(cylinder.state).toBe('Received');
    }
    expect(
      fixture.history.entries.filter((e) => e.eventType === 'Delivered' && e.orderId === order.orderId),
    ).toHaveLength(2);
  });

  it('rejects an empty intake', async () => {
    const fixture = new Fixture();

    const result = await fixture.handle({});

    expect(result).toEqual({ ok: false, error: 'Adicione pelo menos uma botija ao pedido' });
  });

  it('rejects an unknown fulfillment method and an unknown customer', async () => {
    const fixture = new Fixture();

    expect(await fixture.handle({ fulfillmentMethod: 'Drone', newCylinderCount: 1 })).toEqual({
      ok: false,
      error: 'Fulfillment method inválido',
    });
    expect(
      await closeIntake(
        { customerId: newGuid(), newCylinderCount: 1 },
        {
          orders: fixture.orders,
          cylinders: fixture.cylinders,
          history: fixture.history,
          customers: fakeCustomerRepository(fixture.customer),
        },
      ),
    ).toEqual({ ok: false, error: 'Cliente não encontrado' });
  });

  it('rejects a cylinder that is already on the reused order', async () => {
    const fixture = new Fixture();
    unwrap(await fixture.handle({ newCylinderCount: 1 }));
    const [order] = fixture.orders.all;
    const [cylinder] = await fixture.cylinders.findByOrderId(order.orderId);

    const result = await fixture.handle({ existingCylinderIds: [cylinder.cylinderId] });

    expect(result).toEqual({ ok: false, error: `Botija #${cylinder.sequentialNumber} já está neste pedido` });
  });
});
