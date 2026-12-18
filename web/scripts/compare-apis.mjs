/**
 * Replays one shop visit against two API bases and diffs the responses.
 * Guids and timestamps are masked, because each API mints its own.
 *
 * Local only: it truncates the database named by DATABASE_URL, and refuses to
 * unless that host is localhost. The two bases must also be localhost unless
 * --allow-remote is passed (truncate still requires a local database).
 *
 *   DATABASE_URL=postgres://devuser:devpass@localhost:5432/devdb \
 *   COMPARE_A=http://localhost:5001 COMPARE_B=http://localhost:3010 \
 *   npm run compare:apis
 */
import { spawnSync } from 'node:child_process';

const databaseUrl = process.env.DATABASE_URL;
const baseA = process.env.COMPARE_A ?? 'http://localhost:5001';
const baseB = process.env.COMPARE_B ?? 'http://localhost:3010';
const apiKey = process.env.API_KEY ?? 'oficina';
const allowRemote = process.argv.includes('--allow-remote');

function hostnameOf(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} is not a URL: ${value}`);
  }
  return url.hostname;
}

function assertLocal(hostname, label) {
  if (!allowRemote && hostname !== 'localhost' && hostname !== '127.0.0.1') {
    throw new Error(`${label} points at ${hostname}. Refusing to call anything but localhost without --allow-remote.`);
  }
}

const dbHost = hostnameOf(databaseUrl ?? 'postgres://localhost', 'DATABASE_URL');
if (!databaseUrl || (dbHost !== 'localhost' && dbHost !== '127.0.0.1')) {
  throw new Error('DATABASE_URL must be set and point at localhost. This script truncates that database.');
}
assertLocal(hostnameOf(baseA, 'COMPARE_A'), 'COMPARE_A');
assertLocal(hostnameOf(baseB, 'COMPARE_B'), 'COMPARE_B');

function truncate() {
  const result = spawnSync('psql', [databaseUrl, '-v', 'ON_ERROR_STOP=1', '-c', 'TRUNCATE "CylinderHistory", "CylinderRefs", "Orders", "Cylinders", "Customers", "AppSettings"'], {
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || 'psql truncate failed');
  }
}

function mask(value) {
  if (typeof value === 'string') {
    return value
      .replace(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g, 'GUID')
      .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, 'DATE');
  }
  if (Array.isArray(value)) {
    return value.map(mask);
  }
  if (value != null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mask(item)]));
  }
  return value;
}

async function call(base, method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'X-Api-Key': apiKey, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text.slice(0, 200);
    }
  }
  return { status: response.status, body: parsed };
}

async function visit(base) {
  const steps = [];
  const record = async (name, method, path, body) => {
    const outcome = await call(base, method, path, body);
    steps.push({ name, status: outcome.status, body: mask(outcome.body) });
    if (outcome.status >= 400) {
      throw new Error(`${name} failed on ${base}: ${outcome.status} ${JSON.stringify(outcome.body)}`);
    }
    return outcome.body;
  };

  const customer = await record('create customer', 'POST', '/api/customers', {
    name: 'Tiago',
    phone: '912 552 003',
    phoneType: 'pt',
  });
  await record('search customers', 'GET', '/api/customers?query=tia');
  const intake = await record('close intake', 'POST', '/api/orders/intake', {
    customerId: customer.customerId,
    fulfillmentMethod: 'Pickup',
    refillPaid: false,
    shippingPaid: false,
    existingCylinderIds: [],
    newCylinderCount: 2,
  });
  await record('filling queue', 'GET', '/api/cylinders/filling-queue');
  await record('mark order ready', 'POST', '/api/cylinders/batch/mark-ready', { orderId: intake.orderId });
  await record('ready for pickup', 'GET', '/api/orders/ready-for-pickup');
  const first = intake.addedCylinders[0].cylinderId;
  await record('deliver first', 'POST', `/api/orders/${intake.orderId}/cylinders/${first}/deliver`);
  await record('history', 'GET', `/api/cylinders/${first}/history`);
  await record('scan second', 'GET', '/api/cylinders/scan/2');
  await record('tracking', 'GET', '/api/tracking/status?phone=912552003');
  await record('dashboard', 'GET', '/api/reports/stats?days=7');
  await record('business overview', 'GET', '/api/business/overview?days=30');
  await record('app settings', 'GET', '/api/settings');
  const duplicate = await call(base, 'POST', '/api/customers', {
    name: 'Outro',
    phone: '912552003',
    phoneType: 'pt',
  });
  steps.push({ name: 'duplicate customer', status: duplicate.status, body: mask(duplicate.body) });
  return steps;
}

function diffs(left, right) {
  const found = [];
  const count = Math.max(left.length, right.length);
  for (let index = 0; index < count; index++) {
    const a = left[index];
    const b = right[index];
    if (!a || !b || a.name !== b.name || a.status !== b.status || JSON.stringify(a.body) !== JSON.stringify(b.body)) {
      found.push({ step: a?.name ?? b?.name ?? String(index), a, b });
    }
  }
  return found;
}

truncate();
const sideA = await visit(baseA);
truncate();
const sideB = await visit(baseB);
const mismatches = diffs(sideA, sideB);

const healthA = await call(baseA, 'GET', '/health');
const healthB = await call(baseB, 'GET', '/api/health');

const report = {
  comparedAt: new Date().toISOString(),
  baseA,
  baseB,
  steps: sideA.length,
  mismatches,
  health: {
    dotnetPath: '/health',
    dotnet: healthA,
    nextPath: '/api/health',
    next: healthB,
  },
};

console.log(JSON.stringify(report, null, 2));
if (mismatches.length > 0 || healthA.body?.status !== 'ok' || healthB.body?.status !== 'ok') {
  process.exitCode = 1;
}
