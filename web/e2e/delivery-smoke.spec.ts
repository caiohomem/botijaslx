import { test, expect } from '@playwright/test';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { t } from './helpers/messages';

test.describe('Delivery — smoke', () => {
  test('delivery (In) page loads customer search in pt-PT', async ({ page }) => {
    await loginAsOperator(page);
    await waitForAppReady(page);
    await page.goto('/delivery');

    await expect(page.getByText(t.navigation.delivery)).toBeVisible();
    await expect(page.getByPlaceholder(t.customer.search)).toBeVisible({ timeout: 15_000 });
  });
});