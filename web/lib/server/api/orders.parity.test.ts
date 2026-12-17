import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as undoHistory } from '@/app/api/cylinders/[cylinderId]/history/[historyEntryId]/undo/route';
import { GET as cylinderHistory } from '@/app/api/cylinders/[cylinderId]/history/route';
import { POST as markReady } from '@/app/api/cylinders/[cylinderId]/mark-ready/route';
import { POST as reportProblem } from '@/app/api/cylinders/[cylinderId]/report-problem/route';
import { DELETE as deleteCylinder } from '@/app/api/cylinders/[cylinderId]/route';
import { POST as markReadyBatch } from '@/app/api/cylinders/batch/mark-ready/route';
import { GET as fillingQueue } from '@/app/api/cylinders/filling-queue/route';
import { GET as problems } from '@/app/api/cylinders/problems/route';
import { GET as scanCylinder } from '@/app/api/cylinders/scan/[qrToken]/route';
import { POST as createCustomer } from '@/app/api/customers/route';
import { POST as deliver } from '@/app/api/orders/[orderId]/cylinders/[cylinderId]/deliver/route';
import { POST as addCylinder } from '@/app/api/orders/[orderId]/cylinders/route';
import { POST as addBatch } from '@/app/api/orders/[orderId]/cylinders/batch/route';
import { POST as cancelOrder } from '@/app/api/orders/[orderId]/cancel/route';
import { POST as markShipped } from '@/app/api/orders/[orderId]/mark-shipped/route';
import { DELETE as deleteOrder, GET as getOrder } from '@/app/api/orders/[orderId]/route';
import { POST as intake } from '@/app/api/orders/intake/route';
import { GET as readyForPickup } from '@/app/api/orders/ready-for-pickup/route';
import { POST as createOrder } from '@/app/api/orders/route';
import { createDb, type Db } from '@/lib/server/db';

/*
 * Runs the same order and cylinder flows against the .NET API and these routes.
 *   TEST_DATABASE_URL=postgres://devuser:devpass@localhost:5432/devdb npm test
 */
const url = process.env.TEST_DATABASE_URL;
const isLocal = url != null && ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
const NET = process.env.NET_API_URL ?? 'http://localhost:5001';
const KEY = 'oficina';

type Outcome = { status: number; body: unknown };

function normalize(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g, 'GUID')
      .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, 'DATE');
  }
  if (Array.isArray(value)) {
    return value.map(normalize);
  }
  if (value != null && typeof value === 'object') {
    const { traceId: _traceId, ...rest } = value as Record<string, unknown>;
    return Object.fromEntries(Object.entries(rest).map(([key, item]) => [key, normalize(item)]));
  }
  return value;
}

type Handler = (request: Request, context: { params: Record<string, string> }) => Response | Promise<Response>;

describe.skipIf(!isLocal)('order and cylinder routes match the .NET API', () => {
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

  async function net(method: string, path: string, body?: unknown): Promise<Outcome> {
    const response = await fetch(`${NET}${path}`, {
      method,
      headers: { 'X-Api-Key': KEY, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }

  async function call(handler: Handler, path: string, init: { method?: string; body?: unknown; params?: Record<string, string> } = {}): Promise<Outcome> {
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

  async function compare(run: (http: (method: string, path: string, body?: unknown) => Promise<Outcome>) => Promise<unknown>) {
    expect(netUp, `the .NET API is not running at ${NET}`).toBe(true);
    await truncate();
    const fromNet = await run(net);
    await truncate();
    const fromTs = await run(async (method, path, body) => {
      const id = path.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [];
      const params = {
        orderId: id[0] ?? '',
        id: id[0] ?? '',
        cylinderId: path.includes('/orders/') && path.includes('/cylinders/') ? (id[1] ?? '') : (id[0] ?? ''),
        historyEntryId: id[1] ?? '',
        qrToken: decodeURIComponent(path.split('/').pop() ?? ''),
      };
      const route = routeFor(method, path);
      return call(route, path, { method, body, params });
    });
    expect(normalize(fromTs)).toEqual(normalize(fromNet));
  }

  it('fills, readies and delivers an intake', async () => {
    await compare(async (http) => {
      const customer = await http('POST', '/api/customers', { name: 'Tiago', phone: '912552003', phoneType: 'pt' });
      const customerId = (customer.body as { customerId: string }).customerId;
      const opened = await http('POST', '/api/orders/intake', { customerId, newCylinderCount: 2 });
      const orderId = (opened.body as { orderId: string }).orderId;
      const [first, second] = (opened.body as { addedCylinders: { cylinderId: string }[] }).addedCylinders;
      const queue = await http('GET', '/api/cylinders/filling-queue');
      const readyOne = await http('POST', `/api/cylinders/${first.cylinderId}/mark-ready`);
      const readyRest = await http('POST', '/api/cylinders/batch/mark-ready', { orderId });
      const pickup = await http('GET', '/api/orders/ready-for-pickup');
      const delivered = await http('POST', `/api/orders/${orderId}/cylinders/${first.cylinderId}/deliver`);
      const history = await http('GET', `/api/cylinders/${first.cylinderId}/history`);
      const problem = await http('POST', `/api/cylinders/${second.cylinderId}/report-problem`, { type: 'leak', notes: 'fuga' });
      const problemList = await http('GET', '/api/cylinders/problems');
      const secondHistory = await http('GET', `/api/cylinders/${second.cylinderId}/history`);
      const problemEvent = (secondHistory.body as { history: { id: string; eventType: string }[] }).history.find(
        (entry) => entry.eventType === 'ProblemReported',
      );
      const undone = await http('POST', `/api/cylinders/${second.cylinderId}/history/${problemEvent!.id}/undo`, { comment: '  foi engano  ' });
      const finished = await http('POST', `/api/orders/${orderId}/cylinders/${second.cylinderId}/deliver`);
      const scanned = await http('GET', '/api/cylinders/scan/%230002');
      return [opened, queue, readyOne, readyRest, pickup, delivered, history, problem, problemList, undone, finished, scanned];
    });
  });

  it('creates an order from the customer alone and adds cylinders', async () => {
    await compare(async (http) => {
      const customer = await http('POST', '/api/customers', { name: 'Ana', phone: '913000001', phoneType: 'pt' });
      const customerId = (customer.body as { customerId: string }).customerId;
      const created = await http('POST', '/api/orders', { customerId });
      const orderId = (created.body as { orderId: string }).orderId;
      const added = await http('POST', `/api/orders/${orderId}/cylinders`, {});
      const rejected = await http('POST', `/api/orders/${orderId}/cylinders/batch`, {});
      const batch = await http('POST', `/api/orders/${orderId}/cylinders/batch`, { quantity: 1 });
      const missing = await http('GET', `/api/orders/${orderId}`);
      const unknown = await http('POST', '/api/orders', { customerId: '00000000-0000-0000-0000-000000000099' });
      const badMethod = await http('POST', '/api/orders', { customerId, fulfillmentMethod: 'Drone' });
      return [created, added, rejected, batch, missing, unknown, badMethod];
    });
  });

  it('ships a shipping order and cancels another', async () => {
    await compare(async (http) => {
      const customer = await http('POST', '/api/customers', { name: 'Rui', phone: '914000002', phoneType: 'pt' });
      const customerId = (customer.body as { customerId: string }).customerId;
      const shipping = await http('POST', '/api/orders/intake', { customerId, fulfillmentMethod: 'Shipping', newCylinderCount: 1 });
      const shippingId = (shipping.body as { orderId: string }).orderId;
      await http('POST', '/api/cylinders/batch/mark-ready', { orderId: shippingId });
      const shipped = await http('POST', `/api/orders/${shippingId}/mark-shipped`);

      const pickup = await http('POST', '/api/orders/intake', { customerId, newCylinderCount: 1 });
      const pickupId = (pickup.body as { orderId: string }).orderId;
      const cancelled = await http('POST', `/api/orders/${pickupId}/cancel`, { notes: '  desistiu  ' });
      const stillThere = await http('DELETE', `/api/orders/${pickupId}`);
      return [shipped, cancelled, stillThere];
    });
  });

  it('deletes a cylinder and the open order it leaves empty', async () => {
    await compare(async (http) => {
      const customer = await http('POST', '/api/customers', { name: 'Lia', phone: '915000003', phoneType: 'pt' });
      const customerId = (customer.body as { customerId: string }).customerId;
      const opened = await http('POST', '/api/orders/intake', { customerId, newCylinderCount: 1 });
      const orderId = (opened.body as { orderId: string }).orderId;
      const cylinderId = (opened.body as { addedCylinders: { cylinderId: string }[] }).addedCylinders[0].cylinderId;
      const removed = await http('DELETE', `/api/cylinders/${cylinderId}`);
      const orderGone = await http('DELETE', `/api/orders/${orderId}`);
      const queue = await http('GET', '/api/cylinders/filling-queue');
      return [removed, orderGone, queue];
    });
  });
});

function routeFor(method: string, path: string): Handler {
  if (method === 'POST' && path === '/api/customers') return createCustomer as Handler;
  if (method === 'POST' && path === '/api/orders') return createOrder as Handler;
  if (method === 'POST' && path === '/api/orders/intake') return intake as Handler;
  if (method === 'GET' && path === '/api/orders/ready-for-pickup') return readyForPickup as Handler;
  if (method === 'GET' && path === '/api/cylinders/filling-queue') return fillingQueue as Handler;
  if (method === 'GET' && path === '/api/cylinders/problems') return problems as Handler;
  if (method === 'POST' && path === '/api/cylinders/batch/mark-ready') return markReadyBatch as Handler;
  if (method === 'POST' && /\/cylinders\/[^/]+\/mark-ready$/.test(path)) return markReady as Handler;
  if (method === 'POST' && /\/report-problem$/.test(path)) return reportProblem as Handler;
  if (method === 'POST' && /\/deliver$/.test(path)) return deliver as Handler;
  if (method === 'GET' && /\/history$/.test(path)) return cylinderHistory as Handler;
  if (method === 'POST' && /\/undo$/.test(path)) return undoHistory as Handler;
  if (method === 'GET' && path.startsWith('/api/cylinders/scan/')) return scanCylinder as Handler;
  if (method === 'POST' && /\/cylinders$/.test(path)) return addCylinder as Handler;
  if (method === 'POST' && /\/cylinders\/batch$/.test(path)) return addBatch as Handler;
  if (method === 'POST' && /\/cancel$/.test(path)) return cancelOrder as Handler;
  if (method === 'POST' && /\/mark-shipped$/.test(path)) return markShipped as Handler;
  if (method === 'DELETE' && path.startsWith('/api/cylinders/')) return deleteCylinder as Handler;
  if (method === 'DELETE' && path.startsWith('/api/orders/')) return deleteOrder as Handler;
  if (method === 'GET' && path.startsWith('/api/orders/')) return getOrder as Handler;
  throw new Error(`No route for ${method} ${path}`);
}
