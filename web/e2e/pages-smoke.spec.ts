import { test, expect } from '@playwright/test';
import { disposeSeededIntake, newRunId, seedIntake, uniquePhone } from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { formatMessage, t } from './helpers/messages';

test.describe('Customers, dashboard, settings, track', () => {
  test('/clientes searches a seeded customer and lists cylinders', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/clientes');

      await expect(page.getByRole('heading', { name: t.clientes.title })).toBeVisible();
      await page.getByPlaceholder(t.customer.searchWithHistory).fill(seeded.customerName);
      await page.getByRole('button', { name: seeded.customerName }).click();

      await expect(page.getByText(seeded.customerName).first()).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(t.order.status.open)).toBeVisible();
      await expect(page.getByRole('button', { name: t.dashboard.cancelOrder })).toBeVisible();
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('cancels an open order from the customer history UI', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/clientes');

      await page.getByPlaceholder(t.customer.searchWithHistory).fill(seeded.customerName);
      await page.getByRole('button', { name: seeded.customerName }).click();
      await expect(page.getByRole('button', { name: t.dashboard.cancelOrder })).toBeVisible({
        timeout: 20_000,
      });

      await page.getByRole('button', { name: t.dashboard.cancelOrder }).click();
      await expect(page.getByRole('heading', { name: t.dashboard.cancelOrderTitle })).toBeVisible();
      await page.getByPlaceholder(t.dashboard.cancelOrderNotesPlaceholder).fill('e2e desistência');
      await page.getByRole('button', { name: t.dashboard.cancelOrder }).last().click();

      await expect(page.getByText(t.order.status.cancelled)).toBeVisible({ timeout: 20_000 });
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('/dashboard loads pt-PT headings without error', async ({ page }) => {
    await loginAsOperator(page);
    await waitForAppReady(page);
    await page.goto('/dashboard');

    await expect(page.getByRole('heading', { name: t.dashboard.title })).toBeVisible();
    await expect(page.getByRole('heading', { name: t.dashboard.sections.now })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText(t.dashboard.stats.cylindersPending)).toBeVisible();
    await expect(page.getByRole('heading', { name: t.dashboard.sections.today })).toBeVisible();
  });

  test('/settings loads for the operator', async ({ page }) => {
    await loginAsOperator(page);
    await waitForAppReady(page);
    await page.goto('/settings');

    await expect(page.getByRole('heading', { name: t.settings.title })).toBeVisible();
    await expect(page.getByText(t.settings.storeInfo)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: t.settings.save })).toBeVisible();
  });

  test('public /track works without login and finds a seeded order', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });

    try {
      await page.goto('/track');
      await waitForAppReady(page);

      await expect(page.getByRole('heading', { name: t.tracking.title })).toBeVisible();
      await expect(page).not.toHaveURL(/\/login/);

      await page.locator('#phone').fill(seeded.customerPhone);
      await page.getByRole('button', { name: t.tracking.submit }).click();

      await expect(
        page.getByText(formatMessage(t.tracking.greeting, { name: seeded.customerName })),
      ).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(t.order.status.open)).toBeVisible();
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('public /track rejects a short phone and reports unknown numbers', async ({ page }) => {
    await page.goto('/track');
    await waitForAppReady(page);

    await page.locator('#phone').fill('123');
    await page.getByRole('button', { name: t.tracking.submit }).click();
    await expect(page.getByText(t.tracking.invalidPhone)).toBeVisible();

    await page.locator('#phone').fill(uniquePhone(newRunId()));
    await page.getByRole('button', { name: t.tracking.submit }).click();
    await expect(page.getByText(t.tracking.notFound)).toBeVisible({ timeout: 20_000 });
  });
});
