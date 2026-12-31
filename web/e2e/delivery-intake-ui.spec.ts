import { test, expect } from '@playwright/test';
import {
  createCustomer,
  disposeCustomerOrders,
  disposeSeededIntake,
  getCustomerCylinders,
  newRunId,
  seedIntake,
  uniquePhone,
} from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { t } from './helpers/messages';

test.describe('Delivery (In) UI', () => {
  test('creates a customer and closes intake with a new cylinder without a printer', async ({
    page,
    request,
  }) => {
    const runId = newRunId();
    const customerName = `E2E ${runId}`;
    const phone = uniquePhone(runId);
    let customerId: string | undefined;

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/delivery');

      const search = page.getByPlaceholder(t.customer.search);
      await expect(search).toBeVisible({ timeout: 15_000 });
      await search.fill(customerName);
      await expect(page.getByText(t.customer.notFound)).toBeVisible({ timeout: 15_000 });
      await page.getByRole('button', { name: `+ ${t.customer.create}` }).click();

      await page.locator('form input[type="text"]').fill(customerName);
      await page.locator('form input[type="tel"]').fill(phone);
      await page.getByRole('button', { name: t.common.save }).click();

      await expect(page.getByRole('heading', { name: customerName })).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: `1 ${t.order.cylinders}` }).click();
      await expect(page.getByText(t.delivery.newCylinderDraft)).toBeVisible();
      await page.getByRole('button', { name: t.delivery.closeOrder }).click();

      await expect(page.getByText(t.delivery.orderClosed)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(t.delivery.labelPreview)).toBeVisible();
      await page.getByRole('button', { name: t.common.close }).click();

      const searchRes = await request.get(`/api/customers?query=${encodeURIComponent(phone)}`, {
        headers: { 'X-Api-Key': process.env.E2E_API_KEY ?? process.env.API_KEY ?? 'oficina' },
      });
      expect(searchRes.ok()).toBeTruthy();
      const found = (await searchRes.json()) as { customers: Array<{ customerId: string; name: string }> };
      customerId = found.customers.find((c) => c.name === customerName)?.customerId;
      expect(customerId).toBeTruthy();

      const cylinders = await getCustomerCylinders(request, customerId!);
      expect(cylinders.orders.some((order) => order.status === 'Open')).toBeTruthy();
      expect(cylinders.cylinders.length).toBeGreaterThan(0);
    } finally {
      if (customerId) {
        await disposeCustomerOrders(request, customerId);
      }
    }
  });

  test('searching a seeded customer shows order history and cylinder list in pt-PT', async ({
    page,
    request,
  }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/delivery');

      await page.getByPlaceholder(t.customer.search).fill(seeded.customerName);
      await page.getByRole('button', { name: seeded.customerName }).click();

      await expect(page.getByRole('heading', { name: seeded.customerName })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText(t.delivery.customerOrderHistory)).toBeVisible();
      await expect(page.getByText(t.order.status.open)).toBeVisible();
      await expect(page.getByText(t.delivery.customerCylinders)).toBeVisible();
      await expect(page.getByText(t.delivery.inFilling)).toBeVisible();
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('unknown customer search shows not found', async ({ page }) => {
    await loginAsOperator(page);
    await waitForAppReady(page);
    await page.goto('/delivery');

    const missing = `E2E missing ${newRunId()}`;
    await page.getByPlaceholder(t.customer.search).fill(missing);
    await expect(page.getByText(t.customer.notFound)).toBeVisible({ timeout: 15_000 });
  });

  test('duplicate phone is rejected when creating a customer', async ({ page, request }) => {
    const runId = newRunId();
    const phone = uniquePhone(runId);
    const existing = await createCustomer(request, {
      name: `E2E dup ${runId}`,
      phone,
    });

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/delivery');

      await page.getByPlaceholder(t.customer.search).fill(`E2E other ${runId}`);
      await expect(page.getByText(t.customer.notFound)).toBeVisible({ timeout: 15_000 });
      await page.getByRole('button', { name: `+ ${t.customer.create}` }).click();

      await page.locator('form input[type="text"]').fill(`E2E other ${runId}`);
      await page.locator('form input[type="tel"]').fill(phone);
      await page.getByRole('button', { name: t.common.save }).click();

      await expect(page.getByText('Customer with this phone already exists')).toBeVisible({
        timeout: 15_000,
      });
    } finally {
      await disposeCustomerOrders(request, existing.customerId);
    }
  });
});
