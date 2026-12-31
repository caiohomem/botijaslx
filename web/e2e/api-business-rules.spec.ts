import { test, expect } from '@playwright/test';
import {
  apiHeaders,
  cancelOrderOrThrow,
  createCustomer,
  deliverCylinder,
  disposeCustomerOrders,
  disposeSeededIntake,
  getCustomerCylinders,
  getFillingQueue,
  getReadyForPickup,
  markCylinderReady,
  markOrderReady,
  newRunId,
  reportCylinderProblem,
  scanCylinder,
  seedIntake,
  uniquePhone,
} from './helpers/api';

test.describe('API business rules', () => {
  test('GET /api/health remains public', async ({ playwright, baseURL }) => {
    const ctx = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: {},
    });
    try {
      const response = await ctx.get('/api/health');
      expect(response.ok()).toBeTruthy();
      await expect(response.json()).resolves.toEqual({ status: 'ok' });
    } finally {
      await ctx.dispose();
    }
  });

  test('protected routes reject a missing API key', async ({ playwright, baseURL }) => {
    const ctx = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: {},
    });
    try {
      const response = await ctx.get('/api/cylinders/filling-queue');
      expect(response.status()).toBe(401);
    } finally {
      await ctx.dispose();
    }
  });

  test('cancel open order removes cylinders from the filling queue', async ({ request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      const cancelled = await cancelOrderOrThrow(request, seeded.orderId, 'cliente desistiu');
      expect(cancelled.status).toBe('Cancelled');

      const queue = await getFillingQueue(request);
      expect(queue.cylinders.filter((c) => c.orderId === seeded.orderId)).toHaveLength(0);

      const customer = await getCustomerCylinders(request, seeded.customerId);
      const order = customer.orders.find((item) => item.orderId === seeded.orderId);
      expect(order?.status).toBe('Cancelled');
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('delivering the last cylinder completes a pickup order', async ({ request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await markOrderReady(request, seeded.orderId);
      const result = await deliverCylinder(
        request,
        seeded.orderId,
        seeded.cylinders[0].cylinderId,
      );
      expect(result.isOrderComplete).toBe(true);
      expect(result.orderStatus).toBe('Completed');

      const customer = await getCustomerCylinders(request, seeded.customerId);
      const order = customer.orders.find((item) => item.orderId === seeded.orderId);
      expect(order?.status).toBe('Completed');
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('filling-queue only includes Received cylinders on Open orders', async ({ request }) => {
    const open = await seedIntake(request, { newCylinderCount: 2 });
    const ready = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await markCylinderReady(request, open.cylinders[0].cylinderId);
      await markOrderReady(request, ready.orderId);

      const queue = await getFillingQueue(request);
      const openInQueue = queue.cylinders.filter((c) => c.orderId === open.orderId);
      expect(openInQueue).toHaveLength(1);
      expect(openInQueue[0].cylinderId).toBe(open.cylinders[1].cylinderId);

      expect(queue.cylinders.filter((c) => c.orderId === ready.orderId)).toHaveLength(0);

      const scanReady = await scanCylinder(request, String(ready.cylinders[0].sequentialNumber));
      expect(scanReady.state).toBe('Ready');
      expect(scanReady.currentOrderStatus).toBe('ReadyForPickup');
    } finally {
      await disposeSeededIntake(request, open);
      await disposeSeededIntake(request, ready);
    }
  });

  test('problem cylinder is not in the filling queue', async ({ request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await reportCylinderProblem(request, seeded.cylinders[0].cylinderId);
      const queue = await getFillingQueue(request);
      expect(queue.cylinders.filter((c) => c.cylinderId === seeded.cylinders[0].cylinderId)).toHaveLength(
        0,
      );

      const scan = await scanCylinder(request, String(seeded.cylinders[0].sequentialNumber));
      expect(scan.state).toBe('Problem');
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('duplicate customer phone is rejected', async ({ request }) => {
    const runId = newRunId();
    const phone = uniquePhone(runId);
    const created = await createCustomer(request, { name: `E2E ${runId}`, phone });

    try {
      const duplicate = await request.post('/api/customers', {
        headers: apiHeaders(),
        data: { name: `E2E dup ${runId}`, phone, phoneType: 'pt' },
      });
      expect(duplicate.status()).toBe(400);
      await expect(duplicate.json()).resolves.toEqual({
        error: 'Customer with this phone already exists',
      });
    } finally {
      await disposeCustomerOrders(request, created.customerId);
    }
  });

  test('ready pickup search returns the seeded customer', async ({ request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await markOrderReady(request, seeded.orderId);
      const ready = await getReadyForPickup(request, seeded.customerName);
      expect(ready.orders.some((order) => order.customerName === seeded.customerName)).toBeTruthy();
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });
});
