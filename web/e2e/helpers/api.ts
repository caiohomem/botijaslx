import type { APIRequestContext } from '@playwright/test';

export type SeededIntake = {
  runId: string;
  customerName: string;
  customerPhone: string;
  customerId: string;
  orderId: string;
  cylinders: Array<{
    cylinderId: string;
    sequentialNumber: number;
    labelToken?: string;
  }>;
};

export type CustomerCylindersPayload = {
  customerId: string;
  name: string;
  phone: string;
  cylinders: Array<{
    cylinderId: string;
    sequentialNumber: number;
    state: string;
    orderId: string;
    orderStatus: string;
  }>;
  orders: Array<{
    orderId: string;
    status: string;
    fulfillmentMethod: string;
    cylinders: Array<{ cylinderId: string; sequentialNumber: number; state: string }>;
  }>;
};

function apiKey(): string {
  return process.env.E2E_API_KEY ?? process.env.API_KEY ?? 'oficina';
}

export function apiHeaders(): Record<string, string> {
  return {
    'X-Api-Key': apiKey(),
    'Content-Type': 'application/json',
  };
}

export function newRunId(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function uniquePhone(runId: string): string {
  const digits = runId.replace(/\D/g, '').slice(-8).padStart(8, '0');
  return `9${digits}`;
}

export async function createCustomer(
  request: APIRequestContext,
  options: { name: string; phone: string; phoneType?: 'pt' | 'international' },
): Promise<{ customerId: string; name: string; phone: string }> {
  const customerRes = await request.post('/api/customers', {
    headers: apiHeaders(),
    data: {
      name: options.name,
      phone: options.phone,
      phoneType: options.phoneType ?? 'pt',
    },
  });
  if (!customerRes.ok()) {
    throw new Error(`create customer failed: ${customerRes.status()} ${await customerRes.text()}`);
  }
  return (await customerRes.json()) as { customerId: string; name: string; phone: string };
}

export async function seedIntake(
  request: APIRequestContext,
  options: {
    newCylinderCount?: number;
    fulfillmentMethod?: 'Pickup' | 'Shipping';
    customerName?: string;
  } = {},
): Promise<SeededIntake> {
  const runId = newRunId();
  const customerName = options.customerName ?? `E2E ${runId}`;
  const customerPhone = uniquePhone(runId);
  const { customerId } = await createCustomer(request, {
    name: customerName,
    phone: customerPhone,
  });

  const intakeRes = await request.post('/api/orders/intake', {
    headers: apiHeaders(),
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
    customerPhone,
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
    headers: apiHeaders(),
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
    headers: apiHeaders(),
  });
  if (!res.ok()) {
    throw new Error(`mark-ready failed: ${res.status()} ${await res.text()}`);
  }
}

export async function reportCylinderProblem(
  request: APIRequestContext,
  cylinderId: string,
  type = 'valve',
  notes = 'e2e problem',
): Promise<void> {
  const res = await request.post(`/api/cylinders/${cylinderId}/report-problem`, {
    headers: apiHeaders(),
    data: { type, notes },
  });
  if (!res.ok()) {
    throw new Error(`report-problem failed: ${res.status()} ${await res.text()}`);
  }
}

export async function scanCylinder(
  request: APIRequestContext,
  token: string,
): Promise<Record<string, unknown>> {
  const encoded = encodeURIComponent(token);
  const res = await request.get(`/api/cylinders/scan/${encoded}`, { headers: apiHeaders() });
  if (!res.ok()) {
    throw new Error(`scan failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

export async function getFillingQueue(request: APIRequestContext) {
  const res = await request.get('/api/cylinders/filling-queue', { headers: apiHeaders() });
  if (!res.ok()) {
    throw new Error(`filling-queue failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as {
    cylinders: Array<{
      cylinderId: string;
      orderId: string;
      fulfillmentMethod: string;
      state?: string;
    }>;
  };
}

export async function getCustomerCylinders(
  request: APIRequestContext,
  customerId: string,
): Promise<CustomerCylindersPayload> {
  const res = await request.get(`/api/customers/${customerId}/cylinders`, { headers: apiHeaders() });
  if (!res.ok()) {
    throw new Error(`customer cylinders failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as CustomerCylindersPayload;
}

export async function getReadyForPickup(
  request: APIRequestContext,
  search?: string,
): Promise<{
  orders: Array<{
    orderId: string;
    customerName: string;
    fulfillmentMethod: string;
  }>;
}> {
  const query = search ? `?search=${encodeURIComponent(search)}` : '';
  const res = await request.get(`/api/orders/ready-for-pickup${query}`, { headers: apiHeaders() });
  if (!res.ok()) {
    throw new Error(`ready-for-pickup failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as {
    orders: Array<{ orderId: string; customerName: string; fulfillmentMethod: string }>;
  };
}

export async function deliverCylinder(
  request: APIRequestContext,
  orderId: string,
  cylinderId: string,
): Promise<Record<string, unknown>> {
  const res = await request.post(`/api/orders/${orderId}/cylinders/${cylinderId}/deliver`, {
    headers: apiHeaders(),
  });
  if (!res.ok()) {
    throw new Error(`deliver failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

export async function markOrderShipped(
  request: APIRequestContext,
  orderId: string,
): Promise<Record<string, unknown>> {
  const res = await request.post(`/api/orders/${orderId}/mark-shipped`, {
    headers: apiHeaders(),
  });
  if (!res.ok()) {
    throw new Error(`mark-shipped failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

export async function cancelOrder(request: APIRequestContext, orderId: string): Promise<void> {
  const res = await request.post(`/api/orders/${orderId}/cancel`, {
    headers: apiHeaders(),
    data: { notes: 'e2e cleanup' },
  });
  if (!res.ok() && res.status() !== 400) {
    throw new Error(`cancel failed: ${res.status()} ${await res.text()}`);
  }
}

export async function cancelOrderOrThrow(
  request: APIRequestContext,
  orderId: string,
  notes = 'e2e cancel',
): Promise<Record<string, unknown>> {
  const res = await request.post(`/api/orders/${orderId}/cancel`, {
    headers: apiHeaders(),
    data: { notes },
  });
  if (!res.ok()) {
    throw new Error(`cancel failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

/** Best-effort cleanup after an isolated E2E run on shared Neon dev. */
export async function disposeSeededIntake(
  request: APIRequestContext,
  seeded: Pick<SeededIntake, 'orderId' | 'cylinders'>,
): Promise<void> {
  await markOrderReady(request, seeded.orderId).catch(() => {});
  for (const cylinder of seeded.cylinders) {
    await deliverCylinder(request, seeded.orderId, cylinder.cylinderId).catch(() => {});
  }
  await markOrderShipped(request, seeded.orderId).catch(() => {});
  await cancelOrder(request, seeded.orderId).catch(() => {});
}

export async function disposeCustomerOrders(
  request: APIRequestContext,
  customerId: string,
): Promise<void> {
  const data = await getCustomerCylinders(request, customerId).catch(() => null);
  if (!data) return;
  for (const order of data.orders) {
    await disposeSeededIntake(request, {
      orderId: order.orderId,
      cylinders: order.cylinders,
    });
  }
}
