import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as businessOverview } from '@/app/api/business/overview/route';
import { GET as financeGet, PUT as financePut } from '@/app/api/business/settings/route';
import { GET as debugAll } from '@/app/api/debug/all/route';
import { GET as debugExport } from '@/app/api/debug/export/route';
import { POST as debugImport } from '@/app/api/debug/import/route';
import { POST as intake } from '@/app/api/orders/intake/route';
import { POST as markReadyBatch } from '@/app/api/cylinders/batch/mark-ready/route';
import { POST as deliver } from '@/app/api/orders/[orderId]/cylinders/[cylinderId]/deliver/route';
import { POST as createCustomer } from '@/app/api/customers/route';
import { GET as stats } from '@/app/api/reports/stats/route';
import { createDb, type Db } from '@/lib/server/db';

const url = process.env.TEST_DATABASE_URL;
const isLocal = url != null && ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
const NET = process.env.NET_API_URL ?? 'http://localhost:5001';
const KEY = 'oficina';

function normalize(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g, 'GUID')
      .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, 'DATE');
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (value != null && typeof value === 'object') {
    const { traceId: _traceId, exportedAt: _exportedAt, importedAt: _importedAt, ...rest } = value as Record<string, unknown>;
    return Object.fromEntries(Object.entries(rest).map(([key, item]) => [key, normalize(item)]));
  }
  return value;
}

type Handler = (request: Request, context: { params: Record<string, string> }) => Response | Promise<Response>;

async function call(handler: Handler, path: string, init: { method?: string; body?: unknown; params?: Record<string, string> } = {}) {
  const response = await handler(
    new Request(`http://localhost:3000${path}`, {
      method: init.method ?? 'GET',
      headers: { 'x-api-key': KEY, 'content-type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
    { params: init.params ?? {} },
  );
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function net(method: string, path: string, body?: unknown) {
  const response = await fetch(`${NET}${path}`, {
    method,
    headers: { 'X-Api-Key': KEY, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

describe.skipIf(!isLocal)('reports, business and debug match the .NET API', () => {
  let db: Db;
  let netUp = false;

  beforeAll(async () => {
    process.env.INTERNAL_API_ENABLED = 'true';
    process.env.DATABASE_URL = url;
    process.env.API_KEY = KEY;
    ({ db } = createDb(url!));
    netUp = await fetch(`${NET}/health`).then((response) => response.ok).catch(() => false);
  });

  afterAll(async () => {
    await db?.execute(sql`TRUNCATE "CylinderHistory", "CylinderRefs", "Orders", "Cylinders", "Customers", "AppSettings"`);
  });

  async function truncate() {
    await db.execute(sql`TRUNCATE "CylinderHistory", "CylinderRefs", "Orders", "Cylinders", "Customers", "AppSettings"`);
  }

  it('reports the same dashboard, overview and finance figures', async () => {
    expect(netUp, `the .NET API is not running at ${NET}`).toBe(true);
    await truncate();
    const customer = await call(createCustomer as Handler, '/api/customers', {
      method: 'POST',
      body: { name: 'Tiago', phone: '912552003', phoneType: 'pt' },
    });
    const customerId = (customer.body as { customerId: string }).customerId;
    const opened = await call(intake as Handler, '/api/orders/intake', {
      method: 'POST',
      body: { customerId, newCylinderCount: 2 },
    });
    const orderId = (opened.body as { orderId: string }).orderId;
    const [first] = (opened.body as { addedCylinders: { cylinderId: string }[] }).addedCylinders;
    await call(markReadyBatch as Handler, '/api/cylinders/batch/mark-ready', { method: 'POST', body: { orderId } });
    await call(deliver as Handler, `/api/orders/${orderId}/cylinders/${first.cylinderId}/deliver`, {
      method: 'POST',
      params: { orderId, cylinderId: first.cylinderId },
    });

    for (const path of ['/api/reports/stats', '/api/reports/stats?days=0', '/api/business/overview', '/api/business/overview?days=7']) {
      const fromNet = await net('GET', path);
      const handler = path.startsWith('/api/reports') ? stats : businessOverview;
      const fromTs = await call(handler as Handler, path);
      expect(fromTs.status, path).toBe(fromNet.status);
      expect(normalize(fromTs.body), path).toEqual(normalize(fromNet.body));
    }

    const bad = await net('GET', '/api/reports/stats?days=abc');
    const badTs = await call(stats as Handler, '/api/reports/stats?days=abc');
    expect(normalize(badTs.body)).toEqual(normalize(bad.body));
  });

  it('clamps finance settings the same way', async () => {
    expect(netUp).toBe(true);
    await truncate();
    const fromNet = await net('PUT', '/api/business/settings', {});
    await truncate();
    const fromTs = await call(financePut as Handler, '/api/business/settings', { method: 'PUT', body: {} });
    expect(fromTs.body).toEqual(fromNet.body);

    const readNet = await net('GET', '/api/business/settings');
    const readTs = await call(financeGet as Handler, '/api/business/settings');
    expect(readTs.body).toEqual(readNet.body);
  });

  it('exports and round-trips a debug snapshot', async () => {
    expect(netUp).toBe(true);
    await truncate();
    const off = await net('GET', '/api/debug/export');
    const offTs = await call(debugExport as Handler, '/api/debug/export');
    expect(offTs.status).toBe(off.status);
    expect(offTs.body).toEqual(off.body);

    const customer = await call(createCustomer as Handler, '/api/customers', {
      method: 'POST',
      body: { name: 'Lia', phone: '915000003', phoneType: 'pt' },
    });
    await call(intake as Handler, '/api/orders/intake', {
      method: 'POST',
      body: { customerId: (customer.body as { customerId: string }).customerId, newCylinderCount: 1 },
    });
    await call(financePut as Handler, '/api/business/settings', {
      method: 'PUT',
      body: { refillPriceEur: 10, sourceCylinderCostEur: 90, sourceCylinderGasKg: 17, consumerCylinderGasG: 425 },
    });
    await db.execute(sql`UPDATE "AppSettings" SET "DebugEnabled" = true`);

    const exportedNet = await net('GET', '/api/debug/export');
    const exportedTs = await call(debugExport as Handler, '/api/debug/export');
    expect(exportedTs.status).toBe(200);
    expect(normalize(exportedTs.body)).toEqual(normalize(exportedNet.body));

    const allNet = await net('GET', '/api/debug/all');
    const allTs = await call(debugAll as Handler, '/api/debug/all');
    expect(normalize(sortSnapshot(allTs.body))).toEqual(normalize(sortSnapshot(allNet.body)));

    const snapshot = exportedNet.body;
    await truncate();
    await db.execute(sql`
      INSERT INTO "AppSettings" (
        "AppSettingsId", "StoreName", "StorePhone", "StoreLink", "AppTitle",
        "WhatsAppMessageTemplate", "ShippingReadyMessageTemplate", "WelcomeMessageTemplate",
        "ThankYouMessageTemplate", "DeadlineMessageTemplate", "PrinterType", "LabelWidthMm",
        "LabelHeightMm", "DebugEnabled", "SoundNotificationsDisabled", "UpdatedAt",
        "RefillPriceEur", "SourceCylinderCostEur", "SourceCylinderGasKg", "ConsumerCylinderGasG"
      ) VALUES (
        '00000000-0000-0000-0000-000000000001', 'n', '', '', '', 'w', 's', 'we', 'th', 'd',
        'label', 50, 75, true, false, now(), 10, 90, 17, 425
      )
    `);
    const imported = await call(debugImport as Handler, '/api/debug/import', { method: 'POST', body: snapshot });
    expect(imported.status).toBe(200);
    expect(normalize(imported.body)).toMatchObject({ customers: 1, orders: 1, cylinders: 1 });
    const after = await net('GET', '/api/debug/export');
    expect(normalize(after.body)).toEqual(normalize(snapshot));
  });
});

function sortSnapshot(body: unknown) {
  if (body == null || typeof body !== 'object') return body;
  const snapshot = body as Record<string, unknown>;
  const by = (key: string, field: string) => {
    const rows = snapshot[key];
    if (!Array.isArray(rows)) return;
    snapshot[key] = [...rows].sort((a, b) => String((a as Record<string, unknown>)[field]).localeCompare(String((b as Record<string, unknown>)[field])));
  };
  by('customers', 'customerId');
  by('orders', 'orderId');
  by('cylinders', 'cylinderId');
  by('cylinderRefs', 'cylinderId');
  by('cylinderHistory', 'id');
  return snapshot;
}
