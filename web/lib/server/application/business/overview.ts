import { and, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { getDb } from '../../db';
import { appSettings, customers, cylinderHistory, cylinders, orders } from '../../db/schema';
import { APP_SETTINGS_SINGLETON_ID, AppSettings } from '../../domain/appSettings';
import { roundHalfEven } from '../../domain/decimal';
import { jsonDate, parseInstant, type Instant } from '../../domain/instant';
import { extractUndoneIds } from '../../domain/services/cylinderHistoryUndo';
import { appSettingsFromRow } from '../../infrastructure/mappers';

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const HISTORY_MONTHS = 12;
const FORECAST_MONTHS = 3;

const dayOf = (instant: Instant) => instant.slice(0, 10);

function utcToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function addMonths(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

function monthLabel(date: Date): string {
  const year = String(date.getUTCFullYear()).slice(2);
  return `${MONTHS[date.getUTCMonth()]}/${year}`;
}

function percentChange(previous: number, current: number): number {
  if (previous === 0) {
    return current === 0 ? 0 : 100;
  }
  return roundHalfEven(((current - previous) / Math.abs(previous)) * 100, 1);
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function linearTrendSlope(values: number[]): number {
  if (values.length < 2) {
    return 0;
  }
  const n = values.length;
  let sumX = 0;
  let sumY = 0;
  let sumXy = 0;
  let sumXx = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXy += i * values[i];
    sumXx += i * i;
  }
  const denominator = n * sumXx - sumX * sumX;
  if (denominator === 0) {
    return 0;
  }
  return (n * sumXy - sumX * sumY) / denominator;
}

function linearTrendIntercept(values: number[], slope: number): number {
  if (values.length === 0) {
    return 0;
  }
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < values.length; i++) {
    sumX += i;
    sumY += values[i];
  }
  return (sumY - slope * sumX) / values.length;
}

type HistoryEvent = { id: string; eventType: string; timestamp: Instant; orderId: string | null; details: string | null };

async function loadFinance() {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.appSettingsId, APP_SETTINGS_SINGLETON_ID)).limit(1);
  const settings = row ? appSettingsFromRow(row) : AppSettings.createDefault();
  const snapshot = settings.snapshot;
  return {
    refillPriceEur: snapshot.refillPriceEur,
    sourceCylinderCostEur: snapshot.sourceCylinderCostEur,
    sourceCylinderGasKg: snapshot.sourceCylinderGasKg,
    consumerCylinderGasG: snapshot.consumerCylinderGasG,
    fillsPerSourceCylinder: settings.fillsPerSourceCylinder,
    gasCostPerFillEur: settings.gasCostPerFillEur,
  };
}

export async function getBusinessOverview(days: number) {
  const safeDays = days >= 1 && days <= 365 ? days : 30;
  const today = utcToday();
  const periodStart = addDays(today, -(safeDays - 1));
  const prevStart = addDays(periodStart, -safeDays);
  const prevEnd = addDays(periodStart, -1);
  const settings = await loadFinance();
  const price = settings.refillPriceEur;
  const gasCost = settings.gasCostPerFillEur;
  const fillsPerSource = settings.fillsPerSourceCylinder;

  const historyRaw = await getDb()
    .select({
      id: cylinderHistory.id,
      eventType: cylinderHistory.eventType,
      timestamp: cylinderHistory.timestamp,
      orderId: cylinderHistory.orderId,
      details: cylinderHistory.details,
    })
    .from(cylinderHistory)
    .where(
      and(
        sql`${cylinderHistory.eventType} in ('MarkedReady', 'Delivered', 'ActionUndone')`,
        gte(cylinderHistory.timestamp, parseInstant(`${isoDay(prevStart)}T00:00:00Z`)),
      ),
    );

  const undone = extractUndoneIds(historyRaw);
  const history: HistoryEvent[] = historyRaw
    .filter(
      (entry) =>
        (entry.eventType === 'MarkedReady' || entry.eventType === 'Delivered') && !undone.has(entry.id.toLowerCase()),
    )
    .map((entry) => ({ ...entry, timestamp: parseInstant(entry.timestamp), orderId: entry.orderId?.toLowerCase() ?? null }));

  const onOrAfter = (instant: Instant, date: Date) => dayOf(instant) >= isoDay(date);
  const onOrBefore = (instant: Instant, date: Date) => dayOf(instant) <= isoDay(date);
  const current = history.filter((entry) => onOrAfter(entry.timestamp, periodStart));
  const previous = history.filter(
    (entry) => onOrAfter(entry.timestamp, prevStart) && onOrBefore(entry.timestamp, prevEnd),
  );
  const countType = (rows: HistoryEvent[], type: string) => rows.filter((entry) => entry.eventType === type).length;

  const fillsDelivered = countType(current, 'Delivered');
  const fillsProduced = countType(current, 'MarkedReady');
  const prevFillsDelivered = countType(previous, 'Delivered');
  const prevFillsProduced = countType(previous, 'MarkedReady');
  const revenue = fillsDelivered * price;
  const periodGasCost = fillsProduced * gasCost;
  const grossProfit = revenue - periodGasCost;

  const dailySeries = Array.from({ length: safeDays }, (_, offset) => {
    const date = isoDay(addDays(periodStart, offset));
    const filled = current.filter((entry) => entry.eventType === 'MarkedReady' && dayOf(entry.timestamp) === date).length;
    const delivered = current.filter((entry) => entry.eventType === 'Delivered' && dayOf(entry.timestamp) === date).length;
    const dayRevenue = delivered * price;
    const dayGas = filled * gasCost;
    return { date, filled, delivered, revenue: dayRevenue, gasCost: dayGas, profit: dayRevenue - dayGas };
  });

  const averageDailyFills = safeDays > 0 ? roundHalfEven(fillsProduced / safeDays, 2) : 0;
  const forecastDays = 30;
  const forecastFills = roundHalfEven(averageDailyFills * forecastDays, 1);
  const forecastRevenue = roundHalfEven(forecastFills * price, 2);
  const forecastGas = roundHalfEven(forecastFills * gasCost, 2);

  const allTimeRaw = await getDb()
    .select({ id: cylinderHistory.id, eventType: cylinderHistory.eventType, details: cylinderHistory.details })
    .from(cylinderHistory)
    .where(or(eq(cylinderHistory.eventType, 'MarkedReady'), eq(cylinderHistory.eventType, 'ActionUndone')));
  const allTimeUndone = extractUndoneIds(allTimeRaw);
  const totalProducedAllTime = allTimeRaw.filter(
    (entry) => entry.eventType === 'MarkedReady' && !allTimeUndone.has(entry.id.toLowerCase()),
  ).length;
  const fillsPerSourceInt = Math.max(1, Math.floor(fillsPerSource));
  const fillsLeft = Math.max(0, fillsPerSourceInt - (totalProducedAllTime % fillsPerSourceInt));
  const daysUntilNext = averageDailyFills > 0 ? Math.ceil(fillsLeft / averageDailyFills) : 0;

  const [{ count: pipelineReadyCount }] = await getDb()
    .select({ count: sql<number>`count(*)::int` })
    .from(cylinders)
    .where(eq(cylinders.state, 'Ready'));
  const [{ count: problemCylinders }] = await getDb()
    .select({ count: sql<number>`count(*)::int` })
    .from(cylinders)
    .where(eq(cylinders.state, 'Problem'));
  const unpaid = await getDb()
    .select({ completedAt: orders.completedAt })
    .from(orders)
    .where(and(eq(orders.status, 'Completed'), eq(orders.refillPaid, false), sql`${orders.completedAt} is not null`));
  const unpaidCompletedOrders = unpaid.filter(
    (row) => row.completedAt != null && dayOf(parseInstant(row.completedAt)) >= isoDay(periodStart),
  ).length;

  const deliveredByOrder = new Map<string, { count: number; lastAt: Instant }>();
  for (const entry of current) {
    if (entry.eventType !== 'Delivered' || entry.orderId == null) {
      continue;
    }
    const currentGroup = deliveredByOrder.get(entry.orderId);
    deliveredByOrder.set(entry.orderId, {
      count: (currentGroup?.count ?? 0) + 1,
      lastAt: currentGroup == null || entry.timestamp > currentGroup.lastAt ? entry.timestamp : currentGroup.lastAt,
    });
  }
  const orderIds = [...deliveredByOrder.keys()];
  const orderRows = orderIds.length
    ? await getDb()
        .select({ orderId: orders.orderId, customerId: orders.customerId })
        .from(orders)
        .where(inArray(orders.orderId, orderIds))
    : [];
  const customerIds = [...new Set(orderRows.map((row) => row.customerId.toLowerCase()))];
  const customerRows = customerIds.length
    ? await getDb()
        .select({ customerId: customers.customerId, name: customers.name })
        .from(customers)
        .where(inArray(customers.customerId, customerIds))
    : [];
  const topCustomers = [...new Map(orderRows.map((row) => [row.customerId.toLowerCase(), [] as { count: number; lastAt: Instant }[]])).keys()]
    .map((customerId) => {
      const groups = orderRows
        .filter((row) => row.customerId.toLowerCase() === customerId)
        .map((row) => deliveredByOrder.get(row.orderId.toLowerCase())!)
        .filter(Boolean);
      const deliveredFills = groups.reduce((sum, group) => sum + group.count, 0);
      const last = groups.map((group) => group.lastAt).sort().at(-1) ?? null;
      return {
        customerId,
        name: customerRows.find((row) => row.customerId.toLowerCase() === customerId)?.name ?? 'Cliente',
        deliveredFills,
        revenue: deliveredFills * price,
        lastDeliveredAt: last == null ? null : jsonDate(last),
      };
    })
    .sort((a, b) => b.deliveredFills - a.deliveredFills)
    .slice(0, 10);

  const weekdayStats = Array.from({ length: 7 }, (_, dow) => {
    const matching = dailySeries.filter((point) => new Date(`${point.date}T00:00:00Z`).getUTCDay() === dow);
    const total = matching.reduce((sum, point) => sum + point.delivered, 0);
    return {
      dayOfWeek: dow,
      dayName: WEEKDAYS[dow],
      averageFills: matching.length > 0 ? roundHalfEven(total / matching.length, 2) : 0,
    };
  });

  return {
    days: safeDays,
    settings,
    fillsDelivered,
    fillsProduced,
    revenue,
    gasCost: periodGasCost,
    grossProfit,
    marginPercent: revenue > 0 ? roundHalfEven((grossProfit / revenue) * 100, 1) : 0,
    sourceCylindersConsumed: fillsPerSource > 0 ? roundHalfEven(fillsProduced / fillsPerSource, 2) : 0,
    prevFillsDelivered,
    prevFillsProduced,
    prevRevenue: prevFillsDelivered * price,
    prevGrossProfit: prevFillsDelivered * price - prevFillsProduced * gasCost,
    revenueChangePercent: percentChange(prevFillsDelivered * price, revenue),
    profitChangePercent: percentChange(prevFillsDelivered * price - prevFillsProduced * gasCost, grossProfit),
    fillsChangePercent: percentChange(prevFillsProduced, fillsProduced),
    dailySeries,
    averageDailyFills,
    forecastDays,
    forecastFills,
    forecastRevenue,
    forecastGasCost: forecastGas,
    forecastProfit: forecastRevenue - forecastGas,
    forecastSourceCylinders: fillsPerSource > 0 ? roundHalfEven(forecastFills / fillsPerSource, 2) : 0,
    daysUntilNextSourceCylinder: daysUntilNext,
    pipelineReadyCount: pipelineReadyCount ?? 0,
    pipelineValue: (pipelineReadyCount ?? 0) * price,
    unpaidCompletedOrders,
    problemCylinders: problemCylinders ?? 0,
    topCustomers,
    weekdayStats,
    monthly: await buildMonthly(price, gasCost, today),
  };
}

async function buildMonthly(price: number, gasCost: number, today: Date) {
  const currentMonthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const historyStart = addMonths(currentMonthStart, -(HISTORY_MONTHS - 1));
  const eventsRaw = await getDb()
    .select({
      id: cylinderHistory.id,
      eventType: cylinderHistory.eventType,
      timestamp: cylinderHistory.timestamp,
      details: cylinderHistory.details,
    })
    .from(cylinderHistory)
    .where(
      and(
        sql`${cylinderHistory.eventType} in ('MarkedReady', 'Delivered', 'ActionUndone')`,
        gte(cylinderHistory.timestamp, parseInstant(`${isoDay(historyStart)}T00:00:00Z`)),
      ),
    );
  const undone = extractUndoneIds(eventsRaw);
  const events = eventsRaw
    .filter(
      (entry) =>
        (entry.eventType === 'MarkedReady' || entry.eventType === 'Delivered') && !undone.has(entry.id.toLowerCase()),
    )
    .map((entry) => ({ ...entry, timestamp: parseInstant(entry.timestamp) }));

  const points = Array.from({ length: HISTORY_MONTHS }, (_, offset) => {
    const monthStart = addMonths(historyStart, offset);
    const monthEnd = addMonths(monthStart, 1);
    const start = parseInstant(`${isoDay(monthStart)}T00:00:00Z`);
    const end = parseInstant(`${isoDay(monthEnd)}T00:00:00Z`);
    const inMonth = events.filter((entry) => entry.timestamp >= start && entry.timestamp < end);
    const delivered = inMonth.filter((entry) => entry.eventType === 'Delivered').length;
    const filled = inMonth.filter((entry) => entry.eventType === 'MarkedReady').length;
    const revenue = delivered * price;
    const monthGas = filled * gasCost;
    const isPartial = monthStart.getTime() === currentMonthStart.getTime();
    const point: MonthlyPoint = {
      month: isoDay(monthStart).slice(0, 7),
      label: monthLabel(monthStart),
      filled,
      delivered,
      revenue,
      gasCost: monthGas,
      profit: revenue - monthGas,
      growthPercent: 0,
      isPartial,
      projectedDelivered: null,
      projectedRevenue: null,
      projectedProfit: null,
      isForecast: false,
    };
    if (isPartial) {
      const daysElapsed = Math.max(1, Math.round((today.getTime() - monthStart.getTime()) / 86_400_000) + 1);
      const daysInMonth = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)).getUTCDate();
      const factor = daysInMonth / daysElapsed;
      const projectedDelivered = roundHalfEven(delivered * factor, 1);
      const projectedRevenue = roundHalfEven(projectedDelivered * price, 2);
      const projectedGas = roundHalfEven(filled * factor * gasCost, 2);
      point.projectedDelivered = projectedDelivered;
      point.projectedRevenue = projectedRevenue;
      point.projectedProfit = projectedRevenue - projectedGas;
    }
    return point;
  });

  for (let i = 1; i < points.length; i++) {
    points[i].growthPercent = percentChange(points[i - 1].delivered, points[i].delivered);
  }

  const closed = points.filter((point) => !point.isPartial);
  const firstActivity = closed.findIndex((point) => point.delivered !== 0);
  const usable = firstActivity < 0 ? [] : closed.slice(firstActivity);

  const slope = linearTrendSlope(usable.map((point) => point.delivered));
  const best = [...usable].sort((a, b) => b.profit - a.profit)[0];

  return {
    history: points,
    forecast: buildForecast(usable, points, slope, price, gasCost, currentMonthStart),
    averageMonthlyGrowthPercent: usable.length > 1 ? roundHalfEven(average(usable.slice(1).map((point) => point.growthPercent)), 1) : 0,
    averageMonthlyDelivered: usable.length > 0 ? roundHalfEven(average(usable.map((point) => point.delivered)), 1) : 0,
    averageMonthlyRevenue: usable.length > 0 ? roundHalfEven(average(usable.map((point) => point.revenue)), 2) : 0,
    averageMonthlyProfit: usable.length > 0 ? roundHalfEven(average(usable.map((point) => point.profit)), 2) : 0,
    bestMonth: best?.label ?? null,
    bestMonthProfit: best?.profit ?? 0,
    trendSlopePerMonth: roundHalfEven(slope, 2),
    totalRevenue: roundHalfEven(usable.reduce((sum, point) => sum + point.revenue, 0), 2),
    totalProfit: roundHalfEven(usable.reduce((sum, point) => sum + point.profit, 0), 2),
    closedMonths: usable.length,
  };
}

type MonthlyPoint = {
  month: string;
  label: string;
  filled: number;
  delivered: number;
  revenue: number;
  gasCost: number;
  profit: number;
  growthPercent: number;
  isPartial: boolean;
  projectedDelivered: number | null;
  projectedRevenue: number | null;
  projectedProfit: number | null;
  isForecast: boolean;
};

function buildForecast(
  closedWithActivity: MonthlyPoint[],
  allPoints: MonthlyPoint[],
  slope: number,
  price: number,
  gasCost: number,
  currentMonthStart: Date,
): MonthlyPoint[] {
  if (closedWithActivity.length === 0) {
    return [];
  }
  const values = closedWithActivity.map((point) => point.delivered);
  const intercept = linearTrendIntercept(values, slope);
  const totalDelivered = closedWithActivity.reduce((sum, point) => sum + point.delivered, 0);
  const totalFilled = closedWithActivity.reduce((sum, point) => sum + point.filled, 0);
  const filledRatio = totalDelivered > 0 ? totalFilled / totalDelivered : 1;
  const partialBump = allPoints.some((point) => point.isPartial) ? 1 : 0;

  return Array.from({ length: FORECAST_MONTHS }, (_, index) => {
    const i = index + 1;
    const monthStart = addMonths(currentMonthStart, i);
    const x = values.length - 1 + i + partialBump;
    const predicted = Math.max(0, intercept + slope * x);
    const predictedRevenue = roundHalfEven(predicted * price, 2);
    const predictedGas = roundHalfEven(predicted * filledRatio * gasCost, 2);
    return {
      month: isoDay(monthStart).slice(0, 7),
      label: monthLabel(monthStart),
      delivered: roundHalfEven(predicted, 0),
      filled: roundHalfEven(predicted * filledRatio, 0),
      revenue: predictedRevenue,
      gasCost: predictedGas,
      profit: predictedRevenue - predictedGas,
      growthPercent: 0,
      isPartial: false,
      projectedDelivered: roundHalfEven(predicted, 1),
      projectedRevenue: predictedRevenue,
      projectedProfit: predictedRevenue - predictedGas,
      isForecast: true,
    };
  });
}
