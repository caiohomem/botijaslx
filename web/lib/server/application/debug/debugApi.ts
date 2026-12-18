import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '../../db';
import { appSettings, customers, cylinderHistory, cylinderRefs, cylinders, orders } from '../../db/schema';
import { jsonDate, parseInstant } from '../../domain/instant';
import { HttpError } from '../../http';
import { LabelToken, PhoneNumber } from '../../domain/valueObjects';
import { APP_SETTINGS_SINGLETON_ID } from '../../domain/appSettings';

const dateOrNull = (value: string | null) => (value == null ? null : jsonDate(parseInstant(value)));
const labelOrNull = (value: string | null) => (value == null ? null : LabelToken.create(value).value);

async function debugEnabled(): Promise<boolean> {
  const [row] = await getDb()
    .select({ debugEnabled: appSettings.debugEnabled })
    .from(appSettings)
    .where(eq(appSettings.appSettingsId, APP_SETTINGS_SINGLETON_ID))
    .limit(1);
  return row?.debugEnabled === true;
}

export async function ensureDebugEnabled(): Promise<void> {
  if (!(await debugEnabled())) {
    throw new HttpError(404, 'Debug desativado');
  }
}

async function settingsRows() {
  const rows = await getDb().select().from(appSettings);
  return rows.map((row) => ({
    appSettingsId: row.appSettingsId.toLowerCase(),
    storeName: row.storeName,
    storePhone: row.storePhone,
    storeLink: row.storeLink,
    appTitle: row.appTitle,
    whatsAppMessageTemplate: row.whatsAppMessageTemplate,
    shippingReadyMessageTemplate: row.shippingReadyMessageTemplate,
    welcomeMessageTemplate: row.welcomeMessageTemplate,
    thankYouMessageTemplate: row.thankYouMessageTemplate,
    deadlineMessageTemplate: row.deadlineMessageTemplate,
    printerType: row.printerType,
    labelWidthMm: row.labelWidthMm,
    labelHeightMm: row.labelHeightMm,
    debugEnabled: row.debugEnabled,
    soundNotificationsDisabled: row.soundNotificationsDisabled,
    refillPriceEur: Number(row.refillPriceEur),
    sourceCylinderCostEur: Number(row.sourceCylinderCostEur),
    sourceCylinderGasKg: Number(row.sourceCylinderGasKg),
    consumerCylinderGasG: Number(row.consumerCylinderGasG),
    updatedAt: jsonDate(parseInstant(row.updatedAt)),
  }));
}

export async function exportDatabase() {
  await ensureDebugEnabled();
  const db = getDb();
  const customerRows = await db.select().from(customers).orderBy(asc(customers.name));
  const orderRows = await db.select().from(orders).orderBy(asc(orders.createdAt));
  const refRows = await db.select().from(cylinderRefs).orderBy(asc(cylinderRefs.orderId), asc(cylinderRefs.cylinderId));
  const cylinderRows = await db.select().from(cylinders).orderBy(asc(cylinders.sequentialNumber));
  const historyRows = await db.select().from(cylinderHistory).orderBy(asc(cylinderHistory.timestamp));
  return {
    exportedAt: jsonDate(parseInstant(new Date().toISOString())),
    customers: customerRows.map((row) => ({
      customerId: row.customerId.toLowerCase(),
      name: row.name,
      phone: PhoneNumber.fromStorage(row.phone).value,
      phoneType: row.phoneType,
      createdAt: jsonDate(parseInstant(row.createdAt)),
    })),
    orders: orderRows.map((row) => ({
      orderId: row.orderId.toLowerCase(),
      customerId: row.customerId.toLowerCase(),
      status: row.status,
      fulfillmentMethod: row.fulfillmentMethod,
      refillPaid: row.refillPaid,
      shippingPaid: row.shippingPaid,
      createdAt: jsonDate(parseInstant(row.createdAt)),
      completedAt: dateOrNull(row.completedAt),
      notifiedAt: dateOrNull(row.notifiedAt),
      shippedAt: dateOrNull(row.shippedAt),
      cancelledAt: dateOrNull(row.cancelledAt),
      cancellationNotes: row.cancellationNotes,
    })),
    cylinderRefs: refRows.map((row) => ({ orderId: row.orderId.toLowerCase(), cylinderId: row.cylinderId.toLowerCase() })),
    cylinders: cylinderRows.map((row) => ({
      cylinderId: row.cylinderId.toLowerCase(),
      sequentialNumber: row.sequentialNumber,
      labelToken: labelOrNull(row.labelToken),
      state: row.state,
      occurrenceNotes: row.occurrenceNotes,
      createdAt: jsonDate(parseInstant(row.createdAt)),
    })),
    cylinderHistory: historyRows.map((row) => ({
      id: row.id.toLowerCase(),
      cylinderId: row.cylinderId.toLowerCase(),
      eventType: row.eventType,
      details: row.details,
      orderId: row.orderId == null ? null : row.orderId.toLowerCase(),
      timestamp: jsonDate(parseInstant(row.timestamp)),
    })),
    appSettings: await settingsRows(),
  };
}

export async function fullSnapshot() {
  await ensureDebugEnabled();
  const db = getDb();
  const exported = await exportDatabase();
  const orderRows = await db.select().from(orders).orderBy(desc(orders.createdAt));
  const historyRows = await db.select().from(cylinderHistory).orderBy(desc(cylinderHistory.timestamp));
  return {
    customers: exported.customers,
    orders: orderRows.map((row) => ({
      orderId: row.orderId.toLowerCase(),
      customerId: row.customerId.toLowerCase(),
      status: row.status,
      fulfillmentMethod: row.fulfillmentMethod,
      refillPaid: row.refillPaid,
      shippingPaid: row.shippingPaid,
      createdAt: jsonDate(parseInstant(row.createdAt)),
      completedAt: dateOrNull(row.completedAt),
      notifiedAt: dateOrNull(row.notifiedAt),
      shippedAt: dateOrNull(row.shippedAt),
    })),
    cylinderRefs: (await db.select().from(cylinderRefs)).map((row) => ({
      orderId: row.orderId.toLowerCase(),
      cylinderId: row.cylinderId.toLowerCase(),
    })),
    cylinders: exported.cylinders,
    cylinderHistory: historyRows.map((row) => ({
      id: row.id.toLowerCase(),
      cylinderId: row.cylinderId.toLowerCase(),
      eventType: row.eventType,
      details: row.details,
      orderId: row.orderId == null ? null : row.orderId.toLowerCase(),
      timestamp: jsonDate(parseInstant(row.timestamp)),
    })),
    appSettings: exported.appSettings,
    omittedTables: [] as string[],
  };
}

export async function customerSnapshot(customerId: string) {
  await ensureDebugEnabled();
  const db = getDb();
  const [customer] = await db.select().from(customers).where(eq(customers.customerId, customerId)).limit(1);
  if (customer == null) {
    throw new HttpError(404, 'Cliente não encontrado');
  }
  const orderRows = await db.select().from(orders).where(eq(orders.customerId, customerId)).orderBy(desc(orders.createdAt));
  const orderIds = orderRows.map((row) => row.orderId);
  const refRows = orderIds.length
    ? await db.select().from(cylinderRefs).where(inArray(cylinderRefs.orderId, orderIds))
    : [];
  const cylinderIds = [...new Set(refRows.map((row) => row.cylinderId))];
  const cylinderRows = cylinderIds.length
    ? await db.select().from(cylinders).where(inArray(cylinders.cylinderId, cylinderIds))
    : [];
  const historyRows = cylinderIds.length
    ? await db
        .select()
        .from(cylinderHistory)
        .where(inArray(cylinderHistory.cylinderId, cylinderIds))
        .orderBy(desc(cylinderHistory.timestamp))
    : [];
  return {
    customer: {
      customerId: customer.customerId.toLowerCase(),
      name: customer.name,
      phone: PhoneNumber.fromStorage(customer.phone).value,
      phoneType: customer.phoneType,
      createdAt: jsonDate(parseInstant(customer.createdAt)),
    },
    orders: orderRows.map((row) => ({
      orderId: row.orderId.toLowerCase(),
      customerId: row.customerId.toLowerCase(),
      status: row.status,
      fulfillmentMethod: row.fulfillmentMethod,
      refillPaid: row.refillPaid,
      shippingPaid: row.shippingPaid,
      createdAt: jsonDate(parseInstant(row.createdAt)),
      completedAt: dateOrNull(row.completedAt),
      notifiedAt: dateOrNull(row.notifiedAt),
      shippedAt: dateOrNull(row.shippedAt),
    })),
    cylinderRefs: refRows.map((row) => ({ orderId: row.orderId.toLowerCase(), cylinderId: row.cylinderId.toLowerCase() })),
    cylinders: cylinderRows.map((row) => ({
      cylinderId: row.cylinderId.toLowerCase(),
      sequentialNumber: row.sequentialNumber,
      labelToken: labelOrNull(row.labelToken),
      state: row.state,
      occurrenceNotes: row.occurrenceNotes,
      createdAt: jsonDate(parseInstant(row.createdAt)),
    })),
    cylinderHistory: historyRows.map((row) => ({
      id: row.id.toLowerCase(),
      cylinderId: row.cylinderId.toLowerCase(),
      eventType: row.eventType,
      details: row.details,
      orderId: row.orderId == null ? null : row.orderId.toLowerCase(),
      timestamp: jsonDate(parseInstant(row.timestamp)),
    })),
    omittedTables: ['AppSettings (configuração global)'],
  };
}

type Snapshot = {
  customers: Record<string, unknown>[] | null;
  orders: Record<string, unknown>[] | null;
  cylinderRefs: Record<string, unknown>[] | null;
  cylinders: Record<string, unknown>[] | null;
  cylinderHistory: Record<string, unknown>[] | null;
  appSettings: Record<string, unknown>[] | null;
};

export async function importDatabase(snapshot: Snapshot) {
  await ensureDebugEnabled();
  if (
    snapshot.customers == null ||
    snapshot.orders == null ||
    snapshot.cylinderRefs == null ||
    snapshot.cylinders == null ||
    snapshot.cylinderHistory == null ||
    snapshot.appSettings == null
  ) {
    throw new HttpError(400, 'Snapshot JSON inválido');
  }

  const db = getDb();
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sqlDelete('CylinderHistory'));
      await tx.execute(sqlDelete('CylinderRefs'));
      await tx.execute(sqlDelete('Cylinders'));
      await tx.execute(sqlDelete('Orders'));
      await tx.execute(sqlDelete('Customers'));
      await tx.execute(sqlDelete('AppSettings'));
      for (const row of snapshot.customers!) await insertRow(tx, 'Customers', row, ['customerId', 'name', 'phone', 'phoneType', 'createdAt']);
      for (const row of snapshot.orders!) {
        await insertRow(tx, 'Orders', row, [
          'orderId', 'customerId', 'status', 'fulfillmentMethod', 'refillPaid', 'shippingPaid', 'createdAt',
          'completedAt', 'notifiedAt', 'shippedAt', 'cancelledAt', 'cancellationNotes',
        ]);
      }
      for (const row of snapshot.cylinders!) {
        await insertRow(tx, 'Cylinders', row, ['cylinderId', 'sequentialNumber', 'labelToken', 'state', 'occurrenceNotes', 'createdAt']);
      }
      for (const row of snapshot.cylinderRefs!) await insertRow(tx, 'CylinderRefs', row, ['orderId', 'cylinderId']);
      for (const row of snapshot.cylinderHistory!) {
        await insertRow(tx, 'CylinderHistory', row, ['id', 'cylinderId', 'eventType', 'details', 'orderId', 'timestamp']);
      }
      for (const row of snapshot.appSettings!) {
        await insertRow(tx, 'AppSettings', row, [
          'appSettingsId', 'storeName', 'storePhone', 'storeLink', 'appTitle', 'whatsAppMessageTemplate',
          'shippingReadyMessageTemplate', 'welcomeMessageTemplate', 'thankYouMessageTemplate', 'deadlineMessageTemplate',
          'printerType', 'labelWidthMm', 'labelHeightMm', 'debugEnabled', 'soundNotificationsDisabled',
          'refillPriceEur', 'sourceCylinderCostEur', 'sourceCylinderGasKg', 'consumerCylinderGasG', 'updatedAt',
        ]);
      }
    });
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    const pg = error as { code?: string; message?: string };
    if (pg.code) {
      throw new HttpError(400, `Falha ao importar snapshot: ${pg.message}`);
    }
    throw error;
  }

  return {
    importedAt: jsonDate(parseInstant(new Date().toISOString())),
    customers: snapshot.customers.length,
    orders: snapshot.orders.length,
    cylinders: snapshot.cylinders.length,
  };
}

const COLUMNS: Record<string, string> = {
  customerId: 'CustomerId', name: 'Name', phone: 'Phone', phoneType: 'PhoneType', createdAt: 'CreatedAt',
  orderId: 'OrderId', status: 'Status', fulfillmentMethod: 'FulfillmentMethod', refillPaid: 'RefillPaid',
  shippingPaid: 'ShippingPaid', completedAt: 'CompletedAt', notifiedAt: 'NotifiedAt', shippedAt: 'ShippedAt',
  cancelledAt: 'CancelledAt', cancellationNotes: 'CancellationNotes', sequentialNumber: 'SequentialNumber',
  labelToken: 'LabelToken', state: 'State', occurrenceNotes: 'OccurrenceNotes', id: 'Id', cylinderId: 'CylinderId',
  eventType: 'EventType', details: 'Details', timestamp: 'Timestamp', appSettingsId: 'AppSettingsId',
  storeName: 'StoreName', storePhone: 'StorePhone', storeLink: 'StoreLink', appTitle: 'AppTitle',
  whatsAppMessageTemplate: 'WhatsAppMessageTemplate', shippingReadyMessageTemplate: 'ShippingReadyMessageTemplate',
  welcomeMessageTemplate: 'WelcomeMessageTemplate', thankYouMessageTemplate: 'ThankYouMessageTemplate',
  deadlineMessageTemplate: 'DeadlineMessageTemplate', printerType: 'PrinterType', labelWidthMm: 'LabelWidthMm',
  labelHeightMm: 'LabelHeightMm', debugEnabled: 'DebugEnabled', soundNotificationsDisabled: 'SoundNotificationsDisabled',
  refillPriceEur: 'RefillPriceEur', sourceCylinderCostEur: 'SourceCylinderCostEur', sourceCylinderGasKg: 'SourceCylinderGasKg',
  consumerCylinderGasG: 'ConsumerCylinderGasG', updatedAt: 'UpdatedAt',
};

function sqlDelete(table: string) {
  return sql.raw(`DELETE FROM "${table}"`);
}

async function insertRow(tx: Pick<ReturnType<typeof getDb>, 'execute'>, table: string, row: Record<string, unknown>, fields: string[]) {
  const columns = fields.map((field) => `"${COLUMNS[field]}"`).join(', ');
  const values = fields.map((field) => sql`${row[field] ?? null}`);
  await tx.execute(sql`INSERT INTO ${sql.raw(`"${table}"`)} (${sql.raw(columns)}) VALUES (${sql.join(values, sql`, `)})`);
}

async function removeOrMissing(found: boolean, remove: () => Promise<void>) {
  await ensureDebugEnabled();
  if (!found) {
    throw new HttpError(404, 'Linha não encontrada');
  }
  await remove();
}

export async function deleteDebugCustomer(customerId: string) {
  const [row] = await getDb().select({ id: customers.customerId }).from(customers).where(eq(customers.customerId, customerId)).limit(1);
  await removeOrMissing(row != null, () => getDb().delete(customers).where(eq(customers.customerId, customerId)).then(() => undefined));
}

export async function deleteDebugOrder(orderId: string) {
  const [row] = await getDb().select({ id: orders.orderId }).from(orders).where(eq(orders.orderId, orderId)).limit(1);
  await removeOrMissing(row != null, () => getDb().delete(orders).where(eq(orders.orderId, orderId)).then(() => undefined));
}

export async function deleteDebugCylinder(cylinderId: string) {
  const [row] = await getDb().select({ id: cylinders.cylinderId }).from(cylinders).where(eq(cylinders.cylinderId, cylinderId)).limit(1);
  await removeOrMissing(row != null, () => getDb().delete(cylinders).where(eq(cylinders.cylinderId, cylinderId)).then(() => undefined));
}

export async function deleteDebugHistory(historyId: string) {
  const [row] = await getDb().select({ id: cylinderHistory.id }).from(cylinderHistory).where(eq(cylinderHistory.id, historyId)).limit(1);
  await removeOrMissing(row != null, () => getDb().delete(cylinderHistory).where(eq(cylinderHistory.id, historyId)).then(() => undefined));
}

export async function deleteDebugCylinderRef(orderId: string, cylinderId: string) {
  await ensureDebugEnabled();
  const [row] = await getDb()
    .select({ orderId: cylinderRefs.orderId })
    .from(cylinderRefs)
    .where(and(eq(cylinderRefs.orderId, orderId), eq(cylinderRefs.cylinderId, cylinderId)))
    .limit(1);
  if (row == null) {
    throw new HttpError(404, 'Linha não encontrada');
  }
  await getDb().delete(cylinderRefs).where(and(eq(cylinderRefs.orderId, orderId), eq(cylinderRefs.cylinderId, cylinderId)));
  const [order] = await getDb().select().from(orders).where(and(eq(orders.orderId, orderId), eq(orders.status, 'Open'))).limit(1);
  if (order != null) {
    const refs = await getDb().select({ cylinderId: cylinderRefs.cylinderId }).from(cylinderRefs).where(eq(cylinderRefs.orderId, orderId));
    if (refs.length === 0) {
      await getDb().delete(orders).where(eq(orders.orderId, orderId));
    }
  }
}
