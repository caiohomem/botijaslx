import { and, asc, desc, eq, inArray, isNotNull, max, sql } from 'drizzle-orm';
import type { Customer, CustomerPhoneType } from '../domain/customer';
import type { Cylinder, CylinderState } from '../domain/cylinder';
import type { CylinderHistoryEntry } from '../domain/cylinderHistoryEntry';
import { compareGuids, type Guid } from '../domain/ids';
import { compareInstants, parseInstant, type Instant } from '../domain/instant';
import type { FulfillmentMethod, RefillOrder, RefillOrderStatus } from '../domain/refillOrder';
import type {
  CurrentCylinderOrderInfo,
  CustomerRepository,
  CylinderHistoryRepository,
  CylinderRepository,
  FillingQueueItem,
  ProblemCylinderItem,
  RefillOrderRepository,
} from '../domain/repositories';
import { resolveCylinderReceivedAt } from '../domain/services/cylinderReceivedAt';
import { LabelToken, PhoneNumber } from '../domain/valueObjects';
import { customers, cylinderHistory, cylinderRefs, cylinders, orders } from '../db/schema';
import { customerFromRow } from './mappers';
import type { DbSession } from './session';

const lower = (id: string) => id.toLowerCase();

/** `OrderBy(Status == Open ? 0 : ReadyForPickup ? 1 : Completed ? 2 : 3)`. */
function statusRank(status: string): number {
  return status === 'Open' ? 0 : status === 'ReadyForPickup' ? 1 : status === 'Completed' ? 2 : 3;
}

/**
 * In-memory `OrderBy` on strings in .NET uses the current culture; the API container runs
 * with the invariant culture, whose ICU collation is the root locale.
 */
const invariantCollator = new Intl.Collator('und');

export class DrizzleCustomerRepository implements CustomerRepository {
  constructor(private readonly session: DbSession) {}

  async findById(customerId: Guid): Promise<Customer | null> {
    const [row] = await this.session.exec.select().from(customers).where(eq(customers.customerId, customerId)).limit(1);
    return row ? this.session.trackCustomer(row) : null;
  }

  async findByPhone(phone: PhoneNumber): Promise<Customer | null> {
    // The .NET repository loads every customer and compares the converted value in memory.
    const all = await this.loadAll();
    return all.find((customer) => customer.phone.value === phone.value) ?? null;
  }

  async search(query: string | null): Promise<Customer[]> {
    if (query == null || query.trim() === '') {
      const rows = await this.session.exec.select().from(customers).orderBy(asc(customers.name)).limit(50);
      return rows.map((row) => this.session.trackCustomer(row));
    }

    const searchTerm = query.toLowerCase();
    const all = await this.loadAll();
    return all
      .filter((c) => c.name.toLowerCase().includes(searchTerm) || c.phone.value.includes(searchTerm))
      .sort((a, b) => invariantCollator.compare(a.name, b.name))
      .slice(0, 50);
  }

  async add(customer: Customer): Promise<void> {
    this.session.customers.add(customer);
  }

  async update(customer: Customer): Promise<void> {
    this.session.customers.update(customer);
  }

  async delete(customer: Customer): Promise<void> {
    this.session.customers.remove(customer);
  }

  saveChanges(): Promise<void> {
    return this.session.saveChanges();
  }

  private async loadAll(): Promise<Customer[]> {
    const rows = await this.session.exec.select().from(customers);
    return rows.map((row) => this.session.trackCustomer(row));
  }
}

export class DrizzleCylinderRepository implements CylinderRepository {
  constructor(private readonly session: DbSession) {}

  async findById(cylinderId: Guid): Promise<Cylinder | null> {
    const [row] = await this.session.exec.select().from(cylinders).where(eq(cylinders.cylinderId, cylinderId)).limit(1);
    return row ? this.session.trackCylinder(row) : null;
  }

  async findByLabelToken(labelToken: LabelToken): Promise<Cylinder | null> {
    // Same as .NET: load every cylinder and compare the converted (trimmed, uppercased) token.
    const rows = await this.session.exec.select().from(cylinders);
    const all = rows.map((row) => this.session.trackCylinder(row));
    return all.find((c) => c.labelToken != null && c.labelToken.value === labelToken.value) ?? null;
  }

  async findBySequentialNumber(sequentialNumber: number): Promise<Cylinder | null> {
    const [row] = await this.session.exec
      .select()
      .from(cylinders)
      .where(eq(cylinders.sequentialNumber, sequentialNumber))
      .limit(1);
    return row ? this.session.trackCylinder(row) : null;
  }

  async findInOpenOrder(cylinderId: Guid): Promise<Cylinder | null> {
    return (await this.findOpenOrderId(cylinderId)) == null ? null : this.findById(cylinderId);
  }

  async findOpenOrderId(cylinderId: Guid): Promise<Guid | null> {
    const [row] = await this.session.exec
      .select({ orderId: orders.orderId })
      .from(cylinderRefs)
      .innerJoin(orders, eq(cylinderRefs.orderId, orders.orderId))
      .where(and(eq(cylinderRefs.cylinderId, cylinderId), eq(orders.status, 'Open')))
      .limit(1);
    return row ? lower(row.orderId) : null;
  }

  countPendingByCustomer(customerId: Guid): Promise<number> {
    return this.countDistinctByCustomer(customerId, 'Open', ['Received']);
  }

  countReadyForPickupByCustomer(customerId: Guid): Promise<number> {
    return this.countDistinctByCustomer(customerId, 'ReadyForPickup', ['Ready', 'Problem']);
  }

  async findByOrderId(orderId: Guid): Promise<Cylinder[]> {
    const refRows = await this.session.exec
      .select({ cylinderId: cylinderRefs.cylinderId })
      .from(cylinderRefs)
      .where(eq(cylinderRefs.orderId, orderId));
    return this.loadByIds(refRows.map((r) => r.cylinderId));
  }

  async findByCustomerId(customerId: Guid): Promise<Cylinder[]> {
    const refRows = await this.session.exec
      .selectDistinct({ cylinderId: cylinderRefs.cylinderId })
      .from(cylinderRefs)
      .innerJoin(orders, eq(cylinderRefs.orderId, orders.orderId))
      .where(eq(orders.customerId, customerId));
    return this.loadByIds(refRows.map((r) => r.cylinderId));
  }

  async getProblemCylinders(): Promise<ProblemCylinderItem[]> {
    const problemRows = await this.session.exec.select().from(cylinders).where(eq(cylinders.state, 'Problem'));

    const linkRows = await this.session.exec
      .select({
        cylinderId: cylinderRefs.cylinderId,
        orderId: orders.orderId,
        orderStatus: orders.status,
        createdAt: orders.createdAt,
        customerId: customers.customerId,
        customerName: customers.name,
        customerPhone: customers.phone,
        customerPhoneType: customers.phoneType,
      })
      .from(cylinderRefs)
      .innerJoin(orders, eq(cylinderRefs.orderId, orders.orderId))
      .innerJoin(customers, eq(orders.customerId, customers.customerId));

    const linkByCylinderId = new Map<string, (typeof linkRows)[number]>();
    const problemRank = (status: string) => (status === 'Open' ? 0 : status === 'ReadyForPickup' ? 1 : 2);
    const sortedLinks = [...linkRows].sort(
      (a, b) =>
        problemRank(a.orderStatus) - problemRank(b.orderStatus) ||
        compareInstants(parseInstant(b.createdAt), parseInstant(a.createdAt)),
    );
    for (const link of sortedLinks) {
      const key = lower(link.cylinderId);
      if (!linkByCylinderId.has(key)) {
        linkByCylinderId.set(key, link);
      }
    }

    const items = problemRows.map((row): ProblemCylinderItem => {
      const link = linkByCylinderId.get(lower(row.cylinderId));
      return {
        cylinderId: lower(row.cylinderId),
        sequentialNumber: row.sequentialNumber,
        labelToken:
          row.labelToken != null && row.labelToken.trim() !== '' ? LabelToken.create(row.labelToken).value : null,
        state: row.state as CylinderState,
        occurrenceNotes: row.occurrenceNotes,
        createdAt: parseInstant(row.createdAt),
        orderId: link ? lower(link.orderId) : null,
        orderStatus: link ? (link.orderStatus as RefillOrderStatus) : null,
        customerId: link ? lower(link.customerId) : null,
        customerName: link?.customerName ?? null,
        customerPhone: link ? PhoneNumber.fromStorage(link.customerPhone).value : null,
        customerPhoneType: link ? (link.customerPhoneType as CustomerPhoneType) : null,
      };
    });

    return items.sort(
      (a, b) => compareInstants(b.createdAt, a.createdAt) || a.sequentialNumber - b.sequentialNumber,
    );
  }

  async getFillingQueue(): Promise<FillingQueueItem[]> {
    // Source of truth: Cylinder.State + Order.Status.
    const results = await this.session.exec
      .select({ cylinder: cylinders, order: orders, customer: customers })
      .from(cylinderRefs)
      .innerJoin(cylinders, eq(cylinderRefs.cylinderId, cylinders.cylinderId))
      .innerJoin(orders, eq(cylinderRefs.orderId, orders.orderId))
      .innerJoin(customers, eq(orders.customerId, customers.customerId))
      .where(and(eq(cylinders.state, 'Received'), eq(orders.status, 'Open')));

    if (results.length === 0) {
      return [];
    }

    const orderIds = [...new Set(results.map((r) => r.order.orderId))];
    const cylinderIds = [...new Set(results.map((r) => r.cylinder.cylinderId))];

    const readyRows = await this.session.exec
      .select({ orderId: cylinderRefs.orderId, count: sql<number>`count(*)::int` })
      .from(cylinderRefs)
      .innerJoin(cylinders, eq(cylinderRefs.cylinderId, cylinders.cylinderId))
      .where(and(inArray(cylinderRefs.orderId, orderIds), inArray(cylinders.state, ['Ready', 'Problem', 'Delivered'])))
      .groupBy(cylinderRefs.orderId);
    const readyCounts = new Map(readyRows.map((r) => [lower(r.orderId), r.count]));

    const totalRows = await this.session.exec
      .select({ orderId: cylinderRefs.orderId, count: sql<number>`count(*)::int` })
      .from(cylinderRefs)
      .where(inArray(cylinderRefs.orderId, orderIds))
      .groupBy(cylinderRefs.orderId);
    const totalCounts = new Map(totalRows.map((r) => [lower(r.orderId), r.count]));

    // Reception time is this order's Received event: reused cylinders keep an old CreatedAt.
    const receivedEvents = await this.session.exec
      .select({
        cylinderId: cylinderHistory.cylinderId,
        orderId: cylinderHistory.orderId,
        timestamp: cylinderHistory.timestamp,
        id: cylinderHistory.id,
      })
      .from(cylinderHistory)
      .where(
        and(
          inArray(cylinderHistory.cylinderId, cylinderIds),
          eq(cylinderHistory.eventType, 'Received'),
          isNotNull(cylinderHistory.orderId),
          inArray(cylinderHistory.orderId, orderIds),
        ),
      );

    const receivedAt = new Map<string, { timestamp: Instant; id: string }>();
    for (const event of receivedEvents) {
      const key = `${lower(event.cylinderId)}|${lower(event.orderId!)}`;
      const candidate = { timestamp: parseInstant(event.timestamp), id: lower(event.id) };
      const current = receivedAt.get(key);
      if (
        !current ||
        compareInstants(candidate.timestamp, current.timestamp) > 0 ||
        (candidate.timestamp === current.timestamp && compareGuids(candidate.id, current.id) > 0)
      ) {
        receivedAt.set(key, candidate);
      }
    }

    return results
      .map((r): FillingQueueItem => {
        const cylinder = cylinderFromRowSafe(r.cylinder);
        const customer = customerFromRow(r.customer);
        const orderId = lower(r.order.orderId);
        const receivedEventAt = receivedAt.get(`${cylinder.cylinderId}|${orderId}`)?.timestamp ?? null;
        return {
          cylinderId: cylinder.cylinderId,
          sequentialNumber: cylinder.sequentialNumber,
          labelToken: cylinder.labelToken?.value ?? null,
          state: cylinder.state,
          receivedAt: resolveCylinderReceivedAt(receivedEventAt, parseInstant(r.order.createdAt)),
          orderId,
          customerName: customer.name,
          customerPhone: customer.phone.value,
          customerPhoneType: customer.phoneType,
          fulfillmentMethod: r.order.fulfillmentMethod as FulfillmentMethod,
          totalCylindersInOrder: totalCounts.get(orderId) ?? 0,
          readyCylindersInOrder: readyCounts.get(orderId) ?? 0,
        };
      })
      .sort((a, b) => compareInstants(a.receivedAt, b.receivedAt) || a.sequentialNumber - b.sequentialNumber);
  }

  async add(cylinder: Cylinder): Promise<void> {
    if (cylinder.sequentialNumber === 0) {
      const [{ value }] = await this.session.exec.select({ value: max(cylinders.sequentialNumber) }).from(cylinders);
      const maxDb = value == null ? 0 : Number(value);
      const maxLocal = Math.max(0, ...this.session.cylinders.values().map((c) => c.sequentialNumber));
      cylinder.assignSequentialNumber(Math.max(maxDb, maxLocal) + 1);
    }
    this.session.cylinders.add(cylinder);
  }

  async delete(cylinder: Cylinder): Promise<void> {
    this.session.cylinders.remove(cylinder);
  }

  saveChanges(): Promise<void> {
    return this.session.saveChanges();
  }

  private async loadByIds(ids: string[]): Promise<Cylinder[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.session.exec.select().from(cylinders).where(inArray(cylinders.cylinderId, ids));
    return rows.map((row) => this.session.trackCylinder(row));
  }

  private async countDistinctByCustomer(customerId: Guid, orderStatus: RefillOrderStatus, states: CylinderState[]) {
    const [row] = await this.session.exec
      .select({ count: sql<number>`count(distinct ${cylinders.cylinderId})::int` })
      .from(cylinderRefs)
      .innerJoin(cylinders, eq(cylinderRefs.cylinderId, cylinders.cylinderId))
      .innerJoin(orders, eq(cylinderRefs.orderId, orders.orderId))
      .where(and(eq(orders.customerId, customerId), eq(orders.status, orderStatus), inArray(cylinders.state, states)));
    return row?.count ?? 0;
  }
}

/** Projections read cylinders without tracking them (EF `Select` into a DTO). */
function cylinderFromRowSafe(row: typeof cylinders.$inferSelect) {
  return {
    cylinderId: lower(row.cylinderId),
    sequentialNumber: row.sequentialNumber,
    labelToken: row.labelToken != null && row.labelToken.trim() !== '' ? { value: row.labelToken.trim().toUpperCase() } : null,
    state: row.state as CylinderState,
  };
}

export class DrizzleCylinderHistoryRepository implements CylinderHistoryRepository {
  constructor(private readonly session: DbSession) {}

  async getByCylinderId(cylinderId: Guid): Promise<CylinderHistoryEntry[]> {
    const rows = await this.session.exec
      .select()
      .from(cylinderHistory)
      .where(eq(cylinderHistory.cylinderId, cylinderId))
      .orderBy(desc(cylinderHistory.timestamp));
    return rows.map((row) => this.session.trackHistory(row));
  }

  async findById(historyEntryId: Guid): Promise<CylinderHistoryEntry | null> {
    const [row] = await this.session.exec
      .select()
      .from(cylinderHistory)
      .where(eq(cylinderHistory.id, historyEntryId))
      .limit(1);
    return row ? this.session.trackHistory(row) : null;
  }

  async getLatestByCylinderId(cylinderId: Guid): Promise<CylinderHistoryEntry | null> {
    const [row] = await this.session.exec
      .select()
      .from(cylinderHistory)
      .where(eq(cylinderHistory.cylinderId, cylinderId))
      .orderBy(desc(cylinderHistory.timestamp))
      .limit(1);
    return row ? this.session.trackHistory(row) : null;
  }

  async add(entry: CylinderHistoryEntry): Promise<void> {
    this.session.history.add(entry);
  }

  saveChanges(): Promise<void> {
    return this.session.saveChanges();
  }
}

export class DrizzleRefillOrderRepository implements RefillOrderRepository {
  constructor(private readonly session: DbSession) {}

  async findById(orderId: Guid): Promise<RefillOrder | null> {
    const rows = await this.session.exec.select().from(orders).where(eq(orders.orderId, orderId)).limit(1);
    const [order] = await this.session.trackOrders(rows);
    return order ?? null;
  }

  async findByCylinderId(cylinderId: Guid): Promise<RefillOrder | null> {
    const rows = await this.session.exec
      .select({ orderId: orders.orderId, status: orders.status, createdAt: orders.createdAt })
      .from(cylinderRefs)
      .innerJoin(orders, eq(cylinderRefs.orderId, orders.orderId))
      .where(eq(cylinderRefs.cylinderId, cylinderId));

    const best = rows.sort(
      (a, b) =>
        statusRank(a.status) - statusRank(b.status) ||
        compareInstants(parseInstant(b.createdAt), parseInstant(a.createdAt)),
    )[0];
    return best ? this.findById(lower(best.orderId)) : null;
  }

  async findCurrentCylinderOrdersByCustomer(customerId: Guid): Promise<CurrentCylinderOrderInfo[]> {
    const links = await this.session.exec
      .select({ cylinderId: cylinderRefs.cylinderId, order: orders })
      .from(cylinderRefs)
      .innerJoin(orders, eq(cylinderRefs.orderId, orders.orderId))
      .where(eq(orders.customerId, customerId));

    const groups = new Map<string, CurrentCylinderOrderInfo[]>();
    for (const { cylinderId, order } of links) {
      const info: CurrentCylinderOrderInfo = {
        cylinderId: lower(cylinderId),
        orderId: lower(order.orderId),
        orderStatus: order.status as RefillOrderStatus,
        orderCreatedAt: parseInstant(order.createdAt),
        fulfillmentMethod: order.fulfillmentMethod as FulfillmentMethod,
        refillPaid: order.refillPaid,
        shippingPaid: order.shippingPaid,
        completedAt: order.completedAt == null ? null : parseInstant(order.completedAt),
        cancelledAt: order.cancelledAt == null ? null : parseInstant(order.cancelledAt),
        cancellationNotes: order.cancellationNotes,
      };
      groups.set(info.cylinderId, [...(groups.get(info.cylinderId) ?? []), info]);
    }

    return [...groups.values()].map(
      (group) =>
        group.sort(
          (a, b) =>
            statusRank(a.orderStatus) - statusRank(b.orderStatus) ||
            compareInstants(b.orderCreatedAt, a.orderCreatedAt),
        )[0],
    );
  }

  async findOpenOrdersByCustomer(customerId: Guid): Promise<RefillOrder[]> {
    const rows = await this.session.exec
      .select()
      .from(orders)
      .where(and(eq(orders.customerId, customerId), eq(orders.status, 'Open')));
    return this.session.trackOrders(rows);
  }

  async findAllByCustomer(customerId: Guid): Promise<RefillOrder[]> {
    const rows = await this.session.exec
      .select()
      .from(orders)
      .where(eq(orders.customerId, customerId))
      .orderBy(desc(orders.createdAt));
    return this.session.trackOrders(rows);
  }

  async findReadyForPickup(customerId?: Guid | null): Promise<RefillOrder[]> {
    const readyOrAllCylindersReady = sql`(
      ${orders.status} = 'ReadyForPickup'
      OR (
        ${orders.status} = 'Open'
        AND EXISTS (SELECT 1 FROM "CylinderRefs" cr WHERE cr."OrderId" = ${orders.orderId})
        AND NOT EXISTS (
          SELECT 1 FROM "CylinderRefs" cr
          WHERE cr."OrderId" = ${orders.orderId}
            AND NOT EXISTS (
              SELECT 1 FROM "Cylinders" c
              WHERE c."CylinderId" = cr."CylinderId" AND c."State" IN ('Ready', 'Problem', 'Delivered')
            )
        )
      )
    )`;

    const rows = await this.session.exec
      .select()
      .from(orders)
      .where(customerId ? and(readyOrAllCylindersReady, eq(orders.customerId, customerId)) : readyOrAllCylindersReady);
    return this.session.trackOrders(rows);
  }

  async getReadyAtByOrder(): Promise<Map<Guid, Instant>> {
    const rows = await this.session.exec
      .select({ orderId: cylinderHistory.orderId, readyAt: max(cylinderHistory.timestamp) })
      .from(cylinderHistory)
      .where(and(eq(cylinderHistory.eventType, 'MarkedReady'), isNotNull(cylinderHistory.orderId)))
      .groupBy(cylinderHistory.orderId);

    return new Map(rows.map((row) => [lower(row.orderId!), parseInstant(row.readyAt!)]));
  }

  async add(order: RefillOrder): Promise<void> {
    this.session.addOrder(order);
  }

  async delete(order: RefillOrder): Promise<void> {
    this.session.orders.remove(order);
  }

  saveChanges(): Promise<void> {
    return this.session.saveChanges();
  }

  executeLocked(orderId: Guid, action: () => Promise<void>): Promise<void> {
    return this.session.executeLocked(orderId, action);
  }
}

export type Repositories = {
  session: DbSession;
  customers: DrizzleCustomerRepository;
  cylinders: DrizzleCylinderRepository;
  history: DrizzleCylinderHistoryRepository;
  orders: DrizzleRefillOrderRepository;
};

export function createRepositories(session: DbSession): Repositories {
  return {
    session,
    customers: new DrizzleCustomerRepository(session),
    cylinders: new DrizzleCylinderRepository(session),
    history: new DrizzleCylinderHistoryRepository(session),
    orders: new DrizzleRefillOrderRepository(session),
  };
}
