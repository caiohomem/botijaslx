import { test, expect } from '@playwright/test';
import {
  disposeSeededIntake,
  getCustomerCylinders,
  markOrderReady,
  reportCylinderProblem,
  seedIntake,
} from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { cylinderLabel, formatMessage, t } from './helpers/messages';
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

    await expect(page.getByTestId('filling-alert-error')).toHaveText(
      formatMessage(t.filling.scanNotFound, { code: 'E2E-UNKNOWN-CODE-999999' }),
    );
  });

  test('scanning a problem cylinder shows Problemas queue and current state', async ({
    page,
    request,
  }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });
    const cylinder = seeded.cylinders[0];

    try {
      await reportCylinderProblem(request, cylinder.cylinderId);
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/filling');

      const scanInput = page.getByTestId('filling-scan-input');
      await expect(scanInput).toBeVisible({ timeout: 30_000 });
      await scanInput.fill(cylinderLabel(cylinder.sequentialNumber));
      await page.getByRole('button', { name: 'OK' }).click();

      await expect(page.getByTestId('filling-alert-success')).toHaveText(
        formatMessage(t.filling.scanLocationWithCustomer, {
          cylinder: cylinderLabel(cylinder.sequentialNumber),
          state: t.cylinder.status.problem,
          queue: t.filling.queueProblem,
          orderStatus: t.order.status.readyForPickup,
          name: seeded.customerName,
        }),
      );
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('scanning a delivered cylinder shows it is already delivered', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });
    const cylinder = seeded.cylinders[0];

    try {
      await markOrderReady(request, seeded.orderId);
      await disposeSeededIntake(request, seeded);

      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/filling');

      const scanInput = page.getByTestId('filling-scan-input');
      await expect(scanInput).toBeVisible({ timeout: 30_000 });
      await scanInput.fill(cylinderLabel(cylinder.sequentialNumber));
      await page.getByRole('button', { name: 'OK' }).click();

      await expect(page.getByTestId('filling-alert-success')).toContainText(t.filling.queueDelivered);
      await expect(page.getByTestId('filling-alert-success')).toContainText(t.cylinder.status.delivered);
    } finally {
      await disposeSeededIntake(request, seeded);
    }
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
