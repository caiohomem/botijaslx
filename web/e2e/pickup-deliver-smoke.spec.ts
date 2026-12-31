import { test, expect } from '@playwright/test';
import { disposeSeededIntake, markOrderReady, seedIntake } from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { formatMessage, t } from './helpers/messages';

test.describe('Pickup — deliver smoke', () => {
  test('delivers a ready pickup order from the UI', async ({ page, request }) => {
    const seeded = await seedIntake(request, {
      newCylinderCount: 1,
      customerName: 'E2E Pickup Entrega',
    });
    await markOrderReady(request, seeded.orderId);

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/pickup');

      await page.getByTestId('pickup-search-input').fill('E2E Pickup Entrega');
      await expect(page.getByText('E2E Pickup Entrega')).toBeVisible({ timeout: 30_000 });

      await page.getByRole('button', { name: `✓ ${t('pickup.completeAndThank')}` }).first().click();

      await expect(
        page.getByText(
          formatMessage(t.pickup.confirmDeliver, { count: 1, name: 'E2E Pickup Entrega' }),
        ),
      ).toBeVisible();

      await page.getByRole('button', { name: t('pickup.deliver') }).click();

      await expect(page.getByTestId('pickup-alert-success')).toContainText(
        t.pickup.orderComplete,
      );
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });
});