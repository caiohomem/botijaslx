import type { APIRequestContext } from '@playwright/test';

export type SeededIntake = {
  runId: string;
  customerName: string;
  customerId: string;
  orderId: string;
  cylinders: Array<{
    cylinderId: string;
    sequentialNumber: number;
    labelToken?: string;
  }>;
};

function apiKey(): string {
  return process.env.E2E_API_KEY ?? process.env.API_KEY ?? 'oficina';
}

function headers(): Record<string, string> {
  return {
    'X-Api-Key': apiKey(),
    'Content-Type': 'application/json',
  };
}

function uniquePhone(runId: string): string {
  const digits = runId.replace(/\D/g, '').slice(-8).padStart(8, '0');
  return `9${digits}`;
}

export async function seedIntake(
  request: APIRequestContext,
  options: {
    newCylinderCount?: number;
    fulfillmentMethod?: 'Pickup' | 'Shipping';
    customerName?: string;
  } = {},
): Promise<SeededIntake> {
  const runId = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const customerName = options.customerName ?? `E2E ${runId}`;
  const customerRes = await request.post('/api/customers', {
    headers: headers(),
    data: {
      name: customerName,
      phone: uniquePhone(runId),
      phoneType: 'pt',
    },
  });
  if (!customerRes.ok()) {
    throw new Error(`create customer failed: ${customerRes.status()} ${await customerRes.text()}`);
  }
  const { customerId } = (await customerRes.json()) as { customerId: string };

  const intakeRes = await request.post('/api/orders/intake', {
    headers: headers(),
    data: {
      customerId,
      newCylinderCount: options.newCylinderCount ?? 1,
      fulfillmentMethod: options.fulfillmentMethod ?? 'Pickup',
      refillPaid: false,
      shippingPaid: false,
    },
  });
  if (!intakeRes.ok()) {
    throw new Error(`intake failed: ${intakeRes.status()} ${await intakeRes.text()}`);
  }
  const intake = (await intakeRes.json()) as {
    orderId: string;
    addedCylinders: Array<{ cylinderId: string; sequentialNumber: number; labelToken?: string }>;
  };

  return {
    runId,
    customerName,
    customerId,
    orderId: intake.orderId,
    cylinders: intake.addedCylinders,
  };
}

export async function markOrderReady(
  request: APIRequestContext,
  orderId: string,
): Promise<void> {
  const res = await request.post('/api/cylinders/batch/mark-ready', {
    headers: headers(),
    data: { orderId },
  });
  if (!res.ok()) {
    throw new Error(`mark-ready batch failed: ${res.status()} ${await res.text()}`);
  }
}

export async function markCylinderReady(
  request: APIRequestContext,
  cylinderId: string,
): Promise<void> {
  const res = await request.post(`/api/cylinders/${cylinderId}/mark-ready`, {
    headers: headers(),
  });
  if (!res.ok()) {
    throw new Error(`mark-ready failed: ${res.status()} ${await res.text()}`);
  }
}

export async function scanCylinder(
  request: APIRequestContext,
  token: string,
): Promise<Record<string, unknown>> {
  const encoded = encodeURIComponent(token);
  const res = await request.get(`/api/cylinders/scan/${encoded}`, { headers: headers() });
  if (!res.ok()) {
    throw new Error(`scan failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

export async function getFillingQueue(request: APIRequestContext) {
  const res = await request.get('/api/cylinders/filling-queue', { headers: headers() });
  if (!res.ok()) {
    throw new Error(`filling-queue failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as {
    cylinders: Array<{ cylinderId: string; orderId: string; fulfillmentMethod: string }>;
  };
}

export async function deliverCylinder(
  request: APIRequestContext,
  orderId: string,
  cylinderId: string,
): Promise<void> {
  const res = await request.post(`/api/orders/${orderId}/cylinders/${cylinderId}/deliver`, {
    headers: headers(),
  });
  if (!res.ok()) {
    throw new Error(`deliver failed: ${res.status()} ${await res.text()}`);
  }
}

export async function cancelOrder(request: APIRequestContext, orderId: string): Promise<void> {
  const res = await request.post(`/api/orders/${orderId}/cancel`, {
    headers: headers(),
    data: { notes: 'e2e cleanup' },
  });
  if (!res.ok() && res.status() !== 400) {
    throw new Error(`cancel failed: ${res.status()} ${await res.text()}`);
  }
}

/** Best-effort cleanup after an isolated E2E run on shared Neon dev. */
export async function disposeSeededIntake(
  request: APIRequestContext,
  seeded: SeededIntake,
): Promise<void> {
  await markOrderReady(request, seeded.orderId).catch(() => {});
  for (const cylinder of seeded.cylinders) {
    await deliverCylinder(request, seeded.orderId, cylinder.cylinderId).catch(() => {});
  }
  await cancelOrder(request, seeded.orderId).catch(() => {});
}