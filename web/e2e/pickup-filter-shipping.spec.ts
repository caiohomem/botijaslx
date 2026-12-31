import { test, expect } from '@playwright/test';
import { disposeSeededIntake, markOrderReady, seedIntake } from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { t } from './helpers/messages';

test.describe('Pickup — fulfillment filter', () => {
  test('shipping filter hides pickup-only ready orders', async ({ page, request }) => {
    const pickup = await seedIntake(request, {
      newCylinderCount: 1,
      fulfillmentMethod: 'Pickup',
      customerName: 'E2E Filtro Recolha UI',
    });
    const shipping = await seedIntake(request, {
      newCylinderCount: 1,
      fulfillmentMethod: 'Shipping',
      customerName: 'E2E Filtro Envio UI',
    });
    await markOrderReady(request, pickup.orderId);
    await markOrderReady(request, shipping.orderId);

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/pickup');

      await expect(page.getByText('E2E Filtro Recolha UI')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText('E2E Filtro Envio UI')).toBeVisible();

      await page.getByRole('button', { name: t('pickup.filters.shipping') }).click();

      await expect(page.getByText('E2E Filtro Envio UI')).toBeVisible();
      await expect(page.getByText('E2E Filtro Recolha UI')).toHaveCount(0);

      await page.getByRole('button', { name: t('pickup.filters.pickup') }).click();
      await expect(page.getByText('E2E Filtro Recolha UI')).toBeVisible();
      await expect(page.getByText('E2E Filtro Envio UI')).toHaveCount(0);
    } finally {
      await disposeSeededIntake(request, pickup);
      await disposeSeededIntake(request, shipping);
    }
  });
});