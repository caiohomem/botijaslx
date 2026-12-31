import { test, expect } from '@playwright/test';
import { disposeSeededIntake, getCustomerCylinders, seedIntake } from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { formatMessage, t } from './helpers/messages';
import { fillingOrderCard } from './helpers/ui';

test.describe('Filling UI', () => {
  test('marks a queued cylinder ready with Marcar como Cheia', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/filling');

      const card = fillingOrderCard(page, seeded.customerName);
      await expect(card).toBeVisible({ timeout: 30_000 });
      await card.getByRole('button', { name: t.cylinder.markReady }).click();

      const expected = formatMessage(t.filling.orderComplete, { name: seeded.customerName });
      await expect(page.getByTestId('filling-alert-success')).toContainText(expected);
      await expect(fillingOrderCard(page, seeded.customerName)).toHaveCount(0);
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('reports a problem and the cylinder leaves the filling queue', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/filling');

      const card = fillingOrderCard(page, seeded.customerName);
      await expect(card).toBeVisible({ timeout: 30_000 });
      await card.getByRole('button', { name: t.filling.problem }).click();

      await expect(page.getByRole('heading', { name: t.filling.reportProblem })).toBeVisible();
      await page.getByRole('main').getByRole('combobox').selectOption('valve');
      await page.getByPlaceholder(t.filling.notesPlaceholder).fill('e2e válvula');
      await page.getByRole('button', { name: t.filling.confirmProblem }).click();

      await expect(page.getByTestId('filling-alert-success')).toHaveText(t.filling.problemReported);
      await expect(fillingOrderCard(page, seeded.customerName)).toHaveCount(0);
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('unknown scan code shows not found', async ({ page }) => {
    await loginAsOperator(page);
    await waitForAppReady(page);
    await page.goto('/filling');

    const scanInput = page.getByTestId('filling-scan-input');
    await expect(scanInput).toBeVisible({ timeout: 30_000 });
    await scanInput.fill('E2E-UNKNOWN-CODE-999999');
    await page.getByRole('button', { name: 'OK' }).click();

    await expect(page.getByTestId('filling-alert-error')).toHaveText(t.filling.notFound);
  });

  test('partial fill keeps the order Open and shows progress', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 2 });

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/filling');

      const card = fillingOrderCard(page, seeded.customerName);
      await expect(card).toBeVisible({ timeout: 30_000 });
      await expect(card.getByText(formatMessage(t.filling.progress, { ready: 0, total: 2 }))).toBeVisible();

      await card.getByRole('button', { name: t.cylinder.markReady }).first().click();
      await expect(page.getByTestId('filling-alert-success')).toContainText('marcada como cheia');

      const remaining = fillingOrderCard(page, seeded.customerName);
      await expect(remaining).toBeVisible({ timeout: 15_000 });
      await expect(
        remaining.getByText(formatMessage(t.filling.progress, { ready: 1, total: 2 })),
      ).toBeVisible();

      const customer = await getCustomerCylinders(request, seeded.customerId);
      const order = customer.orders.find((item) => item.orderId === seeded.orderId);
      expect(order?.status).toBe('Open');
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('marking the last cylinder completes the order', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 2 });

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/filling');

      let card = fillingOrderCard(page, seeded.customerName);
      await expect(card).toBeVisible({ timeout: 30_000 });
      await card.getByRole('button', { name: t.cylinder.markReady }).first().click();

      card = fillingOrderCard(page, seeded.customerName);
      await expect(card).toBeVisible({ timeout: 15_000 });
      await card.getByRole('button', { name: t.cylinder.markReady }).click();

      await expect(page.getByTestId('filling-alert-success')).toContainText(
        formatMessage(t.filling.orderComplete, { name: seeded.customerName }),
      );

      const customer = await getCustomerCylinders(request, seeded.customerId);
      const order = customer.orders.find((item) => item.orderId === seeded.orderId);
      expect(order?.status).toBe('ReadyForPickup');
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });
});
