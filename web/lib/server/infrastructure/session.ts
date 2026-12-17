import { and, eq, inArray, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { AppSettings } from '../domain/appSettings';
import type { Customer } from '../domain/customer';
import type { Cylinder } from '../domain/cylinder';
import type { CylinderHistoryEntry } from '../domain/cylinderHistoryEntry';
import type { RefillOrder } from '../domain/refillOrder';
import type { Db } from '../db';
import { appSettings, customers, cylinderHistory, cylinderRefs, cylinders, orders } from '../db/schema';
import {
  appSettingsFromRow,
  appSettingsToRow,
  customerFromRow,
  customerToRow,
  cylinderFromRow,
  cylinderToRow,
  historyFromRow,
  historyToRow,
  orderFromRow,
  orderToRow,
  type AppSettingsRow,
  type CustomerRow,
  type CylinderRow,
  type HistoryRow,
  type OrderRow,
} from './mappers';

/** Either the pool-backed database or the transaction currently open on this session. */
export type Executor = Pick<Db, 'select' | 'insert' | 'update' | 'delete' | 'execute' | 'selectDistinct'>;

type EntryState = 'unchanged' | 'added' | 'deleted';

type Entry<TEntity, TRow> = {
  entity: TEntity;
  state: EntryState;
  /** The row as last read or written; `saveChanges` updates only columns that differ. */
  snapshot: TRow | null;
  /** Orders only: cylinder ids last persisted in CylinderRefs. */
  refs?: Set<string>;
};

class EntitySet<TEntity, TRow extends Record<string, unknown>> {
  readonly entries = new Map<string, Entry<TEntity, TRow>>();

  constructor(
    private readonly keyOf: (entity: TEntity) => string,
    readonly toRow: (entity: TEntity) => TRow,
  ) {}

  get(id: string): TEntity | undefined {
    return this.entries.get(id.toLowerCase())?.entity;
  }

  /** Identity resolution: a row already tracked returns the tracked instance, as in EF. */
  attach(id: string, materialize: () => TEntity, extra?: Partial<Entry<TEntity, TRow>>): TEntity {
    const key = id.toLowerCase();
    const existing = this.entries.get(key);
    if (existing) {
      return existing.entity;
    }
    const entity = materialize();
    this.entries.set(key, { entity, state: 'unchanged', snapshot: this.toRow(entity), ...extra });
    return entity;
  }

  add(entity: TEntity, extra?: Partial<Entry<TEntity, TRow>>): void {
    const key = this.keyOf(entity).toLowerCase();
    const existing = this.entries.get(key);
    if (existing && existing.state === 'deleted') {
      existing.state = 'unchanged';
      return;
    }
    this.entries.set(key, { entity, state: 'added', snapshot: null, ...extra });
  }

  remove(entity: TEntity): void {
    const key = this.keyOf(entity).toLowerCase();
    const existing = this.entries.get(key);
    if (!existing) {
      this.entries.set(key, { entity, state: 'deleted', snapshot: this.toRow(entity) });
      return;
    }
    if (existing.state === 'added') {
      this.entries.delete(key);
      return;
    }
    existing.state = 'deleted';
  }

  /** `DbSet.Update`: start tracking a detached entity as existing. */
  update(entity: TEntity): void {
    const key = this.keyOf(entity).toLowerCase();
    if (!this.entries.has(key)) {
      this.entries.set(key, { entity, state: 'unchanged', snapshot: null });
    }
  }

  detachAll(): void {
    this.entries.clear();
  }

  values(): TEntity[] {
    return [...this.entries.values()].filter((entry) => entry.state !== 'deleted').map((entry) => entry.entity);
  }
}

function changedColumns<TRow extends Record<string, unknown>>(current: TRow, snapshot: TRow | null): Partial<TRow> {
  if (snapshot == null) {
    return current;
  }
  const changes: Partial<TRow> = {};
  for (const key of Object.keys(current) as (keyof TRow)[]) {
    if (current[key] !== snapshot[key]) {
      changes[key] = current[key];
    }
  }
  return changes;
}

/**
 * One per request, standing in for the scoped EF `DbContext` the .NET repositories share:
 * an identity map with change tracking, a single `saveChanges` for everything pending,
 * and the order lock used by `executeLocked`.
 */
export class DbSession {
  private executor: Executor;
  private inTransaction = false;

  readonly customers = new EntitySet<Customer, CustomerRow>((c) => c.customerId, customerToRow);
  readonly cylinders = new EntitySet<Cylinder, CylinderRow>((c) => c.cylinderId, cylinderToRow);
  readonly orders = new EntitySet<RefillOrder, OrderRow>((o) => o.orderId, orderToRow);
  readonly history = new EntitySet<CylinderHistoryEntry, HistoryRow>((h) => h.id, historyToRow);
  readonly settings = new EntitySet<AppSettings, AppSettingsRow>((s) => s.snapshot.appSettingsId, appSettingsToRow);

  constructor(private readonly db: Db) {
    this.executor = db;
  }

  get exec(): Executor {
    return this.executor;
  }

  trackCustomer(row: CustomerRow): Customer {
    return this.customers.attach(row.customerId, () => customerFromRow(row));
  }

  trackCylinder(row: CylinderRow): Cylinder {
    return this.cylinders.attach(row.cylinderId, () => cylinderFromRow(row));
  }

  trackHistory(row: HistoryRow): CylinderHistoryEntry {
    return this.history.attach(row.id, () => historyFromRow(row));
  }

  trackSettings(row: AppSettingsRow): AppSettings {
    return this.settings.attach(row.appSettingsId, () => appSettingsFromRow(row));
  }

  /** Loads orders with their CylinderRefs (`Include(o => o.Cylinders)`). */
  async trackOrders(rows: OrderRow[]): Promise<RefillOrder[]> {
    const untracked = rows.filter((row) => this.orders.get(row.orderId) == null);
    const refsByOrder = new Map<string, string[]>();
    if (untracked.length > 0) {
      const refRows = await this.exec
        .select()
        .from(cylinderRefs)
        .where(inArray(cylinderRefs.orderId, untracked.map((row) => row.orderId)));
      for (const ref of refRows) {
        const key = ref.orderId.toLowerCase();
        refsByOrder.set(key, [...(refsByOrder.get(key) ?? []), ref.cylinderId.toLowerCase()]);
      }
    }

    return rows.map((row) => {
      const cylinderIds = refsByOrder.get(row.orderId.toLowerCase()) ?? [];
      return this.orders.attach(row.orderId, () => orderFromRow(row, cylinderIds), { refs: new Set(cylinderIds) });
    });
  }

  addOrder(order: RefillOrder): void {
    this.orders.add(order, { refs: new Set() });
  }

  /**
   * `ExecuteLockedAsync`: a transaction holding `SELECT ... FOR UPDATE` on the order.
   * Orders and cylinders read before the lock are stale, so they are detached (pending
   * changes on them are dropped, as EF does) and the action must load them again.
   */
  async executeLocked(orderId: string, action: () => Promise<void>): Promise<void> {
    if (this.inTransaction) {
      throw new Error('The connection is already in a transaction and cannot participate in another transaction.');
    }

    await this.db.transaction(async (tx) => {
      this.executor = tx;
      this.inTransaction = true;
      try {
        await tx.execute(sql`SELECT 1 FROM "Orders" WHERE "OrderId" = ${orderId} FOR UPDATE`);
        this.orders.detachAll();
        this.cylinders.detachAll();
        await action();
      } finally {
        this.executor = this.db;
        this.inTransaction = false;
      }
    });
  }

  /** `SaveChangesAsync`: writes every pending change atomically. */
  async saveChanges(): Promise<void> {
    if (this.inTransaction) {
      await this.flush(this.executor);
      return;
    }

    await this.db.transaction(async (tx) => {
      this.executor = tx;
      this.inTransaction = true;
      try {
        await this.flush(tx);
      } finally {
        this.executor = this.db;
        this.inTransaction = false;
      }
    });
  }

  private async flush(tx: Executor): Promise<void> {
    const after: (() => void)[] = [];

    // Dependents first on delete, principals first on insert (CylinderRefs -> Orders).
    for (const [key, entry] of this.orders.entries) {
      const current = new Set(entry.state === 'deleted' ? [] : entry.entity.cylinders.map((ref) => ref.cylinderId));
      for (const cylinderId of entry.refs ?? []) {
        if (!current.has(cylinderId)) {
          await tx
            .delete(cylinderRefs)
            .where(and(eq(cylinderRefs.orderId, key), eq(cylinderRefs.cylinderId, cylinderId)));
        }
      }
    }

    await this.flushSet(tx, this.history, cylinderHistory, cylinderHistory.id, after, 'deletes');
    await this.flushSet(tx, this.cylinders, cylinders, cylinders.cylinderId, after, 'deletes');
    await this.flushSet(tx, this.orders, orders, orders.orderId, after, 'deletes');
    await this.flushSet(tx, this.customers, customers, customers.customerId, after, 'deletes');

    await this.flushSet(tx, this.customers, customers, customers.customerId, after, 'upserts');
    await this.flushSet(tx, this.orders, orders, orders.orderId, after, 'upserts');
    await this.flushSet(tx, this.cylinders, cylinders, cylinders.cylinderId, after, 'upserts');
    await this.flushSet(tx, this.settings, appSettings, appSettings.appSettingsId, after, 'upserts');

    for (const [key, entry] of this.orders.entries) {
      if (entry.state === 'deleted') {
        continue;
      }
      const persisted = entry.refs ?? new Set<string>();
      const current = entry.entity.cylinders.map((ref) => ref.cylinderId.toLowerCase());
      for (const cylinderId of current) {
        if (!persisted.has(cylinderId)) {
          await tx.insert(cylinderRefs).values({ orderId: key, cylinderId });
        }
      }
      after.push(() => {
        entry.refs = new Set(current);
      });
    }

    await this.flushSet(tx, this.history, cylinderHistory, cylinderHistory.id, after, 'upserts');

    for (const apply of after) {
      apply();
    }
  }

  private async flushSet<TEntity, TRow extends Record<string, unknown>>(
    tx: Executor,
    set: EntitySet<TEntity, TRow>,
    table: PgTable,
    keyColumn: PgColumn,
    after: (() => void)[],
    phase: 'deletes' | 'upserts',
  ): Promise<void> {
    for (const [key, entry] of set.entries) {
      if (phase === 'deletes') {
        if (entry.state === 'deleted') {
          await tx.delete(table).where(eq(keyColumn, key));
          after.push(() => set.entries.delete(key));
        }
        continue;
      }

      if (entry.state === 'deleted') {
        continue;
      }

      const row = set.toRow(entry.entity);
      if (entry.state === 'added') {
        await tx.insert(table).values(row);
      } else {
        const changes = changedColumns(row, entry.snapshot);
        if (Object.keys(changes).length > 0) {
          await tx.update(table).set(changes).where(eq(keyColumn, key));
        }
      }
      after.push(() => {
        entry.state = 'unchanged';
        entry.snapshot = row;
      });
    }
  }
}
