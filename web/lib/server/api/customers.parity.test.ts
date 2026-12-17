import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DELETE as deleteCustomer, GET as getCustomer } from '@/app/api/customers/[id]/route';
import { GET as getCylinders } from '@/app/api/customers/[id]/cylinders/route';
import { PUT as updateName } from '@/app/api/customers/[id]/name/route';
import { PUT as updatePhone } from '@/app/api/customers/[id]/phone/route';
import { GET as searchCustomers, POST as createCustomer } from '@/app/api/customers/route';
import { GET as getSettings, PUT as putSettings } from '@/app/api/settings/route';
import { GET as trackingStatus } from '@/app/api/tracking/status/route';
import { closeIntake } from '@/lib/server/application/orders/closeIntake';
import { createDb, type Db } from '@/lib/server/db';
import { createRepositories } from '@/lib/server/infrastructure/repositories';
import { DbSession } from '@/lib/server/infrastructure/session';

/*
 * Compares these routes with the .NET API on the same local database, one side at a time.
 *   TEST_DATABASE_URL=postgres://devuser:devpass@localhost:5432/devdb npm test
 * The .NET API must be running (NET_API_URL, default http://localhost:5001).
 */
const url = process.env.TEST_DATABASE_URL;
const isLocal = url != null && ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
const NET = process.env.NET_API_URL ?? 'http://localhost:5001';
const KEY = 'oficina';

type Outcome = { status: number; body: unknown; location: string | null };

function withoutTrace(body: unknown): unknown {
  if (body == null || typeof body !== 'object') {
    return body;
  }
  const { traceId: _traceId, ...rest } = body as Record<string, unknown>;
  return rest;
}

/** Guids and timestamps differ between the two processes; everything else must not. */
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
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item)]));
  }
  return value;
}

describe.skipIf(!isLocal)('customer, tracking and settings routes match the .NET API', () => {
  let db: Db;
  let netUp = false;

  beforeAll(async () => {
    process.env.INTERNAL_API_ENABLED = 'true';
    process.env.DATABASE_URL = url;
    process.env.API_KEY = KEY;
    ({ db } = createDb(url!));
    netUp = await fetch(`${NET}/health`)
      .then((response) => response.ok)
      .catch(() => false);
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
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, location: response.headers.get('location') };
  }

  async function call(
    handler: (request: Request, context: { params: { id: string } }) => Response | Promise<Response>,
    path: string,
    init: { method?: string; body?: unknown; params?: { id: string } } = {},
  ): Promise<Outcome> {
    const response = await handler(
      new Request(`http://localhost:3000${path}`, {
        method: init.method ?? 'GET',
        headers: { 'x-api-key': KEY, 'content-type': 'application/json' },
        body: init.body === undefined ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body),
      }),
      { params: init.params ?? { id: '' } },
    );
    const text = await response.text();
    return {
      status: response.status,
      body: text ? JSON.parse(text) : null,
      location: response.headers.get('location'),
    };
  }

  async function compare(run: {
    net: () => Promise<Outcome>;
    ts: () => Promise<Outcome>;
  }) {
    expect(netUp, `the .NET API is not running at ${NET}`).toBe(true);
    await truncate();
    const fromNet = await run.net();
    await truncate();
    const fromTs = await run.ts();
    expect(fromTs.status).toBe(fromNet.status);
    expect(normalize(withoutTrace(fromTs.body))).toEqual(normalize(withoutTrace(fromNet.body)));
    return fromTs;
  }

  it('creates a customer', async () => {
    const body = { name: 'Tiago', phone: '912 552 003', phoneType: 'pt' };
    const fromTs = await compare({
      net: () => net('POST', '/api/customers', body),
      ts: () => call(createCustomer, '/api/customers', { method: 'POST', body }),
    });
    const created = fromTs.body as { customerId: string };
    expect(fromTs.location).toBe(`http://localhost:3000/api/Customers/${created.customerId}`);
  });

  it('rejects a duplicate, a short number and an unknown phone type', async () => {
    await truncate();
    await call(createCustomer, '/api/customers', {
      method: 'POST',
      body: { name: 'Tiago', phone: '912552003', phoneType: 'PT' },
    });
    // The .NET side needs the same existing row. Recreate there after comparing the duplicate
    // message, which only depends on a customer with that phone already existing.
    const duplicate = await net('POST', '/api/customers', { name: 'X', phone: '912552003', phoneType: 'PT' });
    expect(duplicate.body).toEqual({ error: 'Customer with this phone already exists' });

    await compare({
      net: async () => {
        await net('POST', '/api/customers', { name: 'Tiago', phone: '912552003', phoneType: 'PT' });
        return net('POST', '/api/customers', { name: 'X', phone: '912552003', phoneType: 'PT' });
      },
      ts: async () => {
        await call(createCustomer, '/api/customers', {
          method: 'POST',
          body: { name: 'Tiago', phone: '912552003', phoneType: 'PT' },
        });
        return call(createCustomer, '/api/customers', {
          method: 'POST',
          body: { name: 'X', phone: '912552003', phoneType: 'PT' },
        });
      },
    });

    const cases = [
      { phone: '123', phoneType: 'pt', error: "Phone number is too short (Parameter 'phone')" },
      { phone: '913000001', phoneType: 'foo', error: 'Invalid phone type' },
      { phone: '913000001', phoneType: 'pt', error: null },
    ];
    for (const item of cases) {
      if (item.error) {
        await compare({
          net: () => net('POST', '/api/customers', { name: 'X', phone: item.phone, phoneType: item.phoneType }),
          ts: () =>
            call(createCustomer, '/api/customers', {
              method: 'POST',
              body: { name: 'X', phone: item.phone, phoneType: item.phoneType },
            }),
        });
      }
    }

    await compare({
      net: () => net('POST', '/api/customers', { name: 'X' }),
      ts: () => call(createCustomer, '/api/customers', { method: 'POST', body: { name: 'X' } }),
    });
    await compare({
      net: () => net('POST', '/api/customers', ''),
      ts: () => call(createCustomer, '/api/customers', { method: 'POST', body: '' }),
    });
  });

  it('searches, renames, changes the phone and deletes', async () => {
    const created = await compare({
      net: () => net('POST', '/api/customers', { name: 'Tiago', phone: '912552003', phoneType: 'pt' }),
      ts: () =>
        call(createCustomer, '/api/customers', {
          method: 'POST',
          body: { name: 'Tiago', phone: '912552003', phoneType: 'pt' },
        }),
    });
    // compare() truncates between sides, so run each read against its own freshly created row.
    await compare({
      net: async () => {
        await net('POST', '/api/customers', { name: 'Tiago', phone: '912552003', phoneType: 'pt' });
        return net('GET', '/api/customers?query=tia');
      },
      ts: async () => {
        await call(createCustomer, '/api/customers', {
          method: 'POST',
          body: { name: 'Tiago', phone: '912552003', phoneType: 'pt' },
        });
        return call(searchCustomers, '/api/customers?query=tia');
      },
    });

    await compare({
      net: async () => {
        const row = await net('POST', '/api/customers', { name: 'Tiago', phone: '912552003', phoneType: 'pt' });
        const id = (row.body as { customerId: string }).customerId;
        return net('PUT', `/api/customers/${id}/name`, { name: ' Tiago Silva ' });
      },
      ts: async () => {
        const row = await call(createCustomer, '/api/customers', {
          method: 'POST',
          body: { name: 'Tiago', phone: '912552003', phoneType: 'pt' },
        });
        const id = (row.body as { customerId: string }).customerId;
        return call(updateName, `/api/customers/${id}/name`, { method: 'PUT', body: { name: ' Tiago Silva ' }, params: { id } });
      },
    });

    await compare({
      net: async () => {
        const row = await net('POST', '/api/customers', { name: 'Tiago', phone: '912552003', phoneType: 'pt' });
        const id = (row.body as { customerId: string }).customerId;
        return net('PUT', `/api/customers/${id}/name`, { name: '  ' });
      },
      ts: async () => {
        const row = await call(createCustomer, '/api/customers', {
          method: 'POST',
          body: { name: 'Tiago', phone: '912552003', phoneType: 'pt' },
        });
        const id = (row.body as { customerId: string }).customerId;
        return call(updateName, `/api/customers/${id}/name`, { method: 'PUT', body: { name: '  ' }, params: { id } });
      },
    });

    await compare({
      net: async () => {
        const row = await net('POST', '/api/customers', { name: 'Tiago', phone: '912552003', phoneType: 'pt' });
        const id = (row.body as { customerId: string }).customerId;
        return net('PUT', `/api/customers/${id}/phone`, { phone: '+351914000000', phoneType: 'international' });
      },
      ts: async () => {
        const row = await call(createCustomer, '/api/customers', {
          method: 'POST',
          body: { name: 'Tiago', phone: '912552003', phoneType: 'pt' },
        });
        const id = (row.body as { customerId: string }).customerId;
        return call(updatePhone, `/api/customers/${id}/phone`, {
          method: 'PUT',
          body: { phone: '+351914000000', phoneType: 'international' },
          params: { id },
        });
      },
    });

    expect(created.status).toBe(201);

    await compare({
      net: async () => {
        const row = await net('POST', '/api/customers', { name: 'Tiago', phone: '912552003', phoneType: 'pt' });
        const id = (row.body as { customerId: string }).customerId;
        return net('DELETE', `/api/customers/${id}`);
      },
      ts: async () => {
        const row = await call(createCustomer, '/api/customers', {
          method: 'POST',
          body: { name: 'Tiago', phone: '912552003', phoneType: 'pt' },
        });
        const id = (row.body as { customerId: string }).customerId;
        return call(deleteCustomer, `/api/customers/${id}`, { method: 'DELETE', params: { id } });
      },
    });
  });

  it('answers 404 for a customer lookup and 400 for a bad id', async () => {
    const id = '00000000-0000-0000-0000-000000000001';
    await compare({
      net: () => net('GET', `/api/customers/${id}`),
      ts: () => call(getCustomer, `/api/customers/${id}`, { params: { id } }),
    });
    await compare({
      net: () => net('GET', '/api/customers/abc/cylinders'),
      ts: () => call(getCylinders, '/api/customers/abc/cylinders', { params: { id: 'abc' } }),
    });
    await compare({
      net: () => net('DELETE', `/api/customers/${id}`),
      ts: () => call(deleteCustomer, `/api/customers/${id}`, { method: 'DELETE', params: { id } }),
    });
  });

  it('tracks by phone the way the public endpoint does', async () => {
    await compare({
      net: () => net('GET', '/api/tracking/status'),
      ts: () => call(trackingStatus, '/api/tracking/status'),
    });
    await compare({
      net: () => net('GET', '/api/tracking/status?phone='),
      ts: () => call(trackingStatus, '/api/tracking/status?phone='),
    });
    await compare({
      net: () => net('GET', '/api/tracking/status?phone=12'),
      ts: () => call(trackingStatus, '/api/tracking/status?phone=12'),
    });
    await compare({
      net: () => net('GET', '/api/tracking/status?phone=910000001'),
      ts: () => call(trackingStatus, '/api/tracking/status?phone=910000001'),
    });
  });

  it('reads and updates settings, including the clamps', async () => {
    await compare({
      net: async () => {
        const outcome = await net('GET', '/api/settings');
        (outcome.body as { updatedAt?: string }).updatedAt = 'DATE';
        return outcome;
      },
      ts: async () => {
        const outcome = await call(getSettings, '/api/settings');
        (outcome.body as { updatedAt?: string }).updatedAt = 'DATE';
        return outcome;
      },
    });

    const update = {
      storeName: ' Loja ',
      storePhone: '1',
      storeLink: 'l',
      appTitle: 't',
      whatsAppMessageTemplate: 'w',
      shippingReadyMessageTemplate: 's',
      welcomeMessageTemplate: 'we',
      thankYouMessageTemplate: 'th',
      deadlineMessageTemplate: 'd',
      printerType: 'A4',
      labelWidthMm: 5,
      labelHeightMm: 300,
      debugEnabled: true,
      soundNotificationsDisabled: true,
    };
    await compare({
      net: async () => {
        const outcome = await net('PUT', '/api/settings', update);
        (outcome.body as { updatedAt?: string }).updatedAt = 'DATE';
        return outcome;
      },
      ts: async () => {
        const outcome = await call(putSettings, '/api/settings', { method: 'PUT', body: update });
        (outcome.body as { updatedAt?: string }).updatedAt = 'DATE';
        return outcome;
      },
    });
  });

  it('returns the same cylinder and tracking view after an intake', async () => {
    expect(netUp, `the .NET API is not running at ${NET}`).toBe(true);

    await truncate();
    const netCustomer = await net('POST', '/api/customers', { name: 'Tiago', phone: '912552003', phoneType: 'pt' });
    const netId = (netCustomer.body as { customerId: string }).customerId;
    expect((await net('POST', '/api/orders/intake', { customerId: netId, newCylinderCount: 2 })).status).toBe(200);
    const netCylinders = await net('GET', `/api/customers/${netId}/cylinders`);
    const netTracking = await net('GET', '/api/tracking/status?phone=912552003');

    await truncate();
    const tsCustomer = await call(createCustomer, '/api/customers', {
      method: 'POST',
      body: { name: 'Tiago', phone: '912552003', phoneType: 'pt' },
    });
    const tsId = (tsCustomer.body as { customerId: string }).customerId;
    const intake = await closeIntake({ customerId: tsId, newCylinderCount: 2 }, createRepositories(new DbSession(db)));
    expect(intake.ok).toBe(true);
    const tsCylinders = await call(getCylinders, `/api/customers/${tsId}/cylinders`, { params: { id: tsId } });
    const tsTracking = await call(trackingStatus, '/api/tracking/status?phone=912552003');

    expect(tsCylinders.status).toBe(netCylinders.status);
    expect(normalize(tsCylinders.body)).toEqual(normalize(netCylinders.body));
    expect(normalize(tsTracking.body)).toEqual(normalize(netTracking.body));
  });
});
