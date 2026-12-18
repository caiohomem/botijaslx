import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeIntake } from '../application/orders/closeIntake';
import { deleteEmptyOpenOrder } from '../application/orders/deleteEmptyOpenOrder';
import { createDb, type Db } from '../db';
import { Customer } from '../domain/customer';
import { Cylinder } from '../domain/cylinder';
import { createHistoryEntry } from '../domain/cylinderHistoryEntry';
import { RefillOrder } from '../domain/refillOrder';
import { LabelToken, PhoneNumber } from '../domain/valueObjects';
import { createRepositories, type Repositories } from './repositories';
import { DbSession } from './session';

/*
 * Runs against a real Postgres migrated by the .NET API. Every test truncates all tables,
 * so it only accepts a local database.
 *   TEST_DATABASE_URL=postgres://devuser:devpass@localhost:5432/devdb npm test
 */
const url = process.env.TEST_DATABASE_URL;
const isLocal = url != null && ['localhost', '127.0.0.1'].includes(new URL(url).hostname);

describe.skipIf(!isLocal)('Drizzle repositories (local Postgres)', () => {
  let db: Db;
  let pool: Pool;

  const newRepos = (): Repositories => createRepositories(new DbSession(db));

  async function seedCustomer(phone = '912552003'): Promise<Customer> {
    const repos = newRepos();
    const customer = Customer.create('Tiago', PhoneNumber.create(phone), 'PT');
    await repos.customers.add(customer);
    await repos.customers.saveChanges();
    return customer;
  }

  beforeAll(() => {
    ({ db, pool } = createDb(url!));
  });

  afterAll(async () => {
    await pool?.end();
  });

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE "CylinderHistory", "CylinderRefs", "Orders", "Cylinders", "Customers", "AppSettings"`,
    );
  });

  it('persists a full intake in one save and reads it back', async () => {
    const customer = await seedCustomer();
    const existing = Cylinder.create(41);
    existing.markAsReady();
    existing.markAsDelivered();
    {
      const repos = newRepos();
      await repos.cylinders.add(existing);
      await repos.cylinders.saveChanges();
    }

    const repos = newRepos();
    const result = await closeIntake(
      { customerId: customer.customerId, existingCylinderIds: [existing.cylinderId], newCylinderCount: 2 },
      repos,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.cylinderCount).toBe(3);
    expect(result.value.addedCylinders.map((c) => c.sequentialNumber)).toEqual([41, 42, 43]);
    expect(result.value.addedCylinders[1].labelToken).toBe(`${result.value.orderId.toUpperCase()}-42`);

    const fresh = newRepos();
    const order = await fresh.orders.findById(result.value.orderId);
    expect(order?.status).toBe('Open');
    expect(order?.cylinders).toHaveLength(3);
    expect(order?.createdAt).toBe(result.value.createdAt);

    const cylinders = await fresh.cylinders.findByOrderId(result.value.orderId);
    expect(cylinders.map((c) => c.state).sort()).toEqual(['Received', 'Received', 'Received']);

    const history = await fresh.history.getByCylinderId(cylinders.find((c) => c.sequentialNumber === 42)!.cylinderId);
    expect(history.map((h) => h.eventType)).toEqual(['LabelAssigned', 'Received']);
    expect(history.every((h) => h.orderId === result.value.orderId)).toBe(true);

    expect(await fresh.cylinders.countPendingByCustomer(customer.customerId)).toBe(3);
  });

  it('keeps microsecond timestamps exactly', async () => {
    const repos = newRepos();
    const entries = Array.from({ length: 5 }, () => createHistoryEntry(Cylinder.create(1).cylinderId, 'Received'));
    for (const entry of entries) {
      await repos.history.add(entry);
    }
    await repos.history.saveChanges();

    const fresh = newRepos();
    for (const entry of entries) {
      expect((await fresh.history.findById(entry.id))?.timestamp).toBe(entry.timestamp);
    }
  });

  it('returns the tracked instance for repeated reads and saves only what changed', async () => {
    const customer = await seedCustomer();
    const repos = newRepos();

    const first = await repos.customers.findById(customer.customerId);
    const second = await repos.customers.findByPhone(PhoneNumber.create('912552003'));
    expect(second).toBe(first);

    first!.updateName('Tiago Silva');
    await repos.customers.saveChanges();

    const reloaded = await newRepos().customers.findById(customer.customerId);
    expect(reloaded?.name).toBe('Tiago Silva');
    expect(reloaded?.createdAt).toBe(customer.createdAt);
  });

  it('detaches orders and cylinders when taking the order lock', async () => {
    const customer = await seedCustomer();
    const order = RefillOrder.create(customer.customerId);
    const cylinder = Cylinder.create(7);
    order.addCylinder(cylinder);
    {
      const repos = newRepos();
      await repos.orders.add(order);
      await repos.cylinders.add(cylinder);
      await repos.orders.saveChanges();
    }

    const repos = newRepos();
    const before = await repos.orders.findById(order.orderId);
    const staleCylinder = await repos.cylinders.findById(cylinder.cylinderId);
    staleCylinder!.markAsReady();

    let inside: RefillOrder | null = null;
    await repos.orders.executeLocked(order.orderId, async () => {
      inside = await repos.orders.findById(order.orderId);
      const cylinders = await repos.cylinders.findByOrderId(order.orderId);
      expect(cylinders[0]).not.toBe(staleCylinder);
      expect(cylinders[0].state).toBe('Received');
    });

    expect(inside).not.toBe(before);
    await repos.orders.saveChanges();
    expect((await newRepos().cylinders.findById(cylinder.cylinderId))?.state).toBe('Received');
  });

  it('records the missed exit and completes the previous order', async () => {
    const customer = await seedCustomer();
    const first = await closeIntake({ customerId: customer.customerId, newCylinderCount: 2 }, newRepos());
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    {
      const repos = newRepos();
      for (const cylinder of await repos.cylinders.findByOrderId(first.value.orderId)) {
        cylinder.markAsReady();
      }
      await repos.cylinders.saveChanges();
    }

    const ids = first.value.addedCylinders.map((c) => c.cylinderId);
    const second = await closeIntake({ customerId: customer.customerId, existingCylinderIds: ids }, newRepos());
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    const fresh = newRepos();
    const previous = await fresh.orders.findById(first.value.orderId);
    expect(second.value.orderId).not.toBe(first.value.orderId);
    expect(previous?.status).toBe('Completed');
    expect(previous?.completedAt).not.toBeNull();
    expect(previous?.cylinders).toHaveLength(2);

    const current = await fresh.orders.findByCylinderId(ids[0]);
    expect(current?.orderId).toBe(second.value.orderId);

    const delivered = (await fresh.history.getByCylinderId(ids[0])).filter((h) => h.eventType === 'Delivered');
    expect(delivered.map((h) => h.orderId)).toEqual([first.value.orderId]);
  });

  it('finds open orders whose cylinders are all ready, and the filling queue', async () => {
    const customer = await seedCustomer();
    const first = await closeIntake({ customerId: customer.customerId, newCylinderCount: 2 }, newRepos());
    if (!first.ok) throw new Error(first.error);

    expect(await newRepos().orders.findReadyForPickup()).toHaveLength(0);
    const queue = await newRepos().cylinders.getFillingQueue();
    expect(queue.map((item) => item.sequentialNumber)).toEqual([1, 2]);
    expect(queue[0]).toMatchObject({ totalCylindersInOrder: 2, readyCylindersInOrder: 0, customerName: 'Tiago' });

    const repos = newRepos();
    for (const cylinder of await repos.cylinders.findByOrderId(first.value.orderId)) {
      cylinder.markAsReady();
    }
    await repos.cylinders.saveChanges();

    const ready = await newRepos().orders.findReadyForPickup(customer.customerId);
    expect(ready.map((o) => o.orderId)).toEqual([first.value.orderId]);
    expect(await newRepos().cylinders.getFillingQueue()).toHaveLength(0);
  });

  it('deletes an empty open order', async () => {
    const customer = await seedCustomer();
    const order = RefillOrder.create(customer.customerId);
    {
      const repos = newRepos();
      await repos.orders.add(order);
      await repos.orders.saveChanges();
    }

    const result = await deleteEmptyOpenOrder({ orderId: order.orderId }, newRepos());

    expect(result.ok).toBe(true);
    expect(await newRepos().orders.findById(order.orderId)).toBeNull();
  });

  it('matches label tokens after the same trim and uppercase as the EF converter', async () => {
    const cylinder = Cylinder.create(5);
    {
      const repos = newRepos();
      await repos.cylinders.add(cylinder);
      await repos.cylinders.saveChanges();
    }
    await db.execute(sql`UPDATE "Cylinders" SET "LabelToken" = ' abc-5 ' WHERE "CylinderId" = ${cylinder.cylinderId}`);

    const found = await newRepos().cylinders.findByLabelToken(LabelToken.create('ABC-5'));
    expect(found?.cylinderId).toBe(cylinder.cylinderId);
  });

  it('rolls back a failed save', async () => {
    await seedCustomer('912552003');
    const repos = newRepos();
    await repos.customers.add(Customer.create('Outro', PhoneNumber.create('913000000'), 'PT'));
    await repos.customers.add(Customer.create('Duplicado', PhoneNumber.create('912552003'), 'PT'));

    await expect(repos.customers.saveChanges()).rejects.toThrow();
    expect(await newRepos().customers.search(null)).toHaveLength(1);
  });
});
