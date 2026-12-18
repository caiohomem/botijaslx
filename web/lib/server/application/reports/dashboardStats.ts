import { and, eq, gte, isNotNull, sql } from 'drizzle-orm';
import { getDb } from '../../db';
import { customers, cylinderHistory, cylinders, orders } from '../../db/schema';
import { parseInstant, type Instant } from '../../domain/instant';
import { extractUndoneIds } from '../../domain/services/cylinderHistoryUndo';

const day = (instant: Instant) => instant.slice(0, 10);

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function countWhere(table: typeof orders | typeof cylinders | typeof customers, where?: ReturnType<typeof eq>) {
  const db = getDb();
  const query = db.select({ count: sql<number>`count(*)::int` }).from(table);
  const [row] = await (where ? query.where(where) : query);
  return row?.count ?? 0;
}

export async function getDashboardStats(days: number) {
  const today = utcToday();
  const weekStart = addDays(today, -6);
  const seriesStart = addDays(today, -(days - 1));
  const historyLoadStart = parseInstant(`${addDays(seriesStart, -30)}T00:00:00Z`);

  const ordersOpen = await countWhere(orders, eq(orders.status, 'Open'));
  const ordersReadyForPickup = await countWhere(
    orders,
    and(eq(orders.status, 'ReadyForPickup'), eq(orders.fulfillmentMethod, 'Pickup')),
  );
  const ordersReadyForShipping = await countWhere(
    orders,
    and(eq(orders.status, 'ReadyForPickup'), eq(orders.fulfillmentMethod, 'Shipping')),
  );

  const completed = await getDb()
    .select({ completedAt: orders.completedAt })
    .from(orders)
    .where(and(eq(orders.status, 'Completed'), isNotNull(orders.completedAt)));
  const completedDays = completed.map((row) => day(parseInstant(row.completedAt!)));
  const ordersCompletedToday = completedDays.filter((value) => value === today).length;
  const ordersCompletedThisWeek = completedDays.filter((value) => value >= weekStart).length;

  const cylindersReceived = await countWhere(cylinders, eq(cylinders.state, 'Received'));
  const cylindersReady = await countWhere(cylinders, eq(cylinders.state, 'Ready'));
  const cylindersWithProblem = await countWhere(cylinders, eq(cylinders.state, 'Problem'));

  const historyRaw = await getDb()
    .select({
      id: cylinderHistory.id,
      eventType: cylinderHistory.eventType,
      timestamp: cylinderHistory.timestamp,
      details: cylinderHistory.details,
    })
    .from(cylinderHistory)
    .where(
      and(
        sql`${cylinderHistory.eventType} in ('Received', 'MarkedReady', 'Delivered', 'ActionUndone')`,
        gte(cylinderHistory.timestamp, historyLoadStart),
      ),
    );

  const undoneIds = extractUndoneIds(historyRaw);
  const active = historyRaw
    .filter((entry) => entry.eventType !== 'ActionUndone' && !undoneIds.has(entry.id.toLowerCase()))
    .map((entry) => ({ ...entry, date: day(parseInstant(entry.timestamp)) }));

  const inSeries = active.filter((entry) => entry.date >= seriesStart);
  const dailySeries = Array.from({ length: days }, (_, offset) => {
    const date = addDays(seriesStart, offset);
    const rows = inSeries.filter((entry) => entry.date === date);
    return {
      date,
      received: rows.filter((entry) => entry.eventType === 'Received').length,
      ready: rows.filter((entry) => entry.eventType === 'MarkedReady').length,
      delivered: rows.filter((entry) => entry.eventType === 'Delivered').length,
    };
  });

  const awaitingPickup = await countWhere(
    orders,
    and(eq(orders.status, 'ReadyForPickup'), eq(orders.fulfillmentMethod, 'Pickup'), sql`${orders.notifiedAt} is null`),
  );
  const awaitingShipping = await countWhere(
    orders,
    and(eq(orders.status, 'ReadyForPickup'), eq(orders.fulfillmentMethod, 'Shipping'), sql`${orders.notifiedAt} is null`),
  );

  return {
    ordersOpen,
    ordersReadyForPickup,
    ordersReadyForShipping,
    ordersCompletedToday,
    ordersCompletedThisWeek,
    ordersAwaitingNotification: awaitingPickup + awaitingShipping,
    ordersAwaitingNotificationPickup: awaitingPickup,
    ordersAwaitingNotificationShipping: awaitingShipping,
    cylindersReceived,
    cylindersReady,
    cylindersWithProblem,
    cylindersFilledToday: active.filter((entry) => entry.eventType === 'MarkedReady' && entry.date === today).length,
    cylindersReceivedToday: active.filter((entry) => entry.eventType === 'Received' && entry.date === today).length,
    cylindersFilledThisWeek: active.filter((entry) => entry.eventType === 'MarkedReady' && entry.date >= weekStart).length,
    totalCustomers: await countWhere(customers),
    dailySeries,
  };
}
