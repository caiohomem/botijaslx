import { test, expect } from '@playwright/test';
import { disposeSeededIntake, markOrderReady, seedIntake } from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { t } from './helpers/messages';

test.describe('Pickup — fulfillment filter', () => {
  test('shipping filter hides pickup-only ready orders', async ({ page, request }) => {
    const pickup = await seedIntake(request, {
      newCylinderCount: 1,
      fulfillmentMethod: 'Pickup',
    });
    const shipping = await seedIntake(request, {
      newCylinderCount: 1,
      fulfillmentMethod: 'Shipping',
    });
    await markOrderReady(request, pickup.orderId);
    await markOrderReady(request, shipping.orderId);

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/pickup');

      const search = page.getByTestId('pickup-search-input');
      await search.fill(pickup.customerName);
      await expect(page.getByText(pickup.customerName)).toBeVisible({ timeout: 30_000 });
      await search.fill(shipping.customerName);
      await expect(page.getByText(shipping.customerName)).toBeVisible({ timeout: 30_000 });
      await search.fill('');

      await search.fill(pickup.customerName);
      await expect(page.getByText(pickup.customerName)).toBeVisible({ timeout: 30_000 });

      await page.getByRole('button', { name: t.pickup.filters.shipping }).click();
      await expect(page.getByText(pickup.customerName)).toHaveCount(0);

      await search.fill(shipping.customerName);
      await expect(page.getByText(shipping.customerName)).toBeVisible({ timeout: 30_000 });

      await page.getByRole('button', { name: t.pickup.filters.pickup }).click();
      await expect(page.getByText(shipping.customerName)).toHaveCount(0);

      await search.fill(pickup.customerName);
      await expect(page.getByText(pickup.customerName)).toBeVisible({ timeout: 30_000 });
    } finally {
      await disposeSeededIntake(request, pickup);
      await disposeSeededIntake(request, shipping);
    }
  });
});
