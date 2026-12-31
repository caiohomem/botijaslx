import { test, expect } from '@playwright/test';
import {
  disposeSeededIntake,
  getReadyForPickup,
  markOrderReady,
  seedIntake,
} from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { formatMessage, t } from './helpers/messages';
import { pickupOrderCard } from './helpers/ui';

test.describe('Pickup and shipping UI', () => {
  test('search finds a seeded ready pickup customer', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });
    await markOrderReady(request, seeded.orderId);

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/pickup');

      await page.getByTestId('pickup-search-input').fill(seeded.customerName);
      await expect(page.getByText(seeded.customerName)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(t.pickup.filters.pickup).first()).toBeVisible();
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('marks a shipping order as sent from the UI', async ({ page, request }) => {
    const seeded = await seedIntake(request, {
      newCylinderCount: 1,
      fulfillmentMethod: 'Shipping',
    });
    await markOrderReady(request, seeded.orderId);

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/pickup');

      await page.getByTestId('pickup-search-input').fill(seeded.customerName);
      const card = pickupOrderCard(page, seeded.customerName);
      await expect(card).toBeVisible({ timeout: 30_000 });
      await card.getByRole('button', { name: `✓ ${t.pickup.completeAndThank}` }).click();

      await expect(page.getByTestId('pickup-alert-success')).toContainText(
        formatMessage(t.pickup.orderCompleteThankYou, { name: seeded.customerName }),
      );
      await expect(page.getByText(seeded.customerName)).toHaveCount(0);

      const ready = await getReadyForPickup(request, seeded.customerName);
      expect(ready.orders.filter((order) => order.customerName === seeded.customerName)).toHaveLength(0);
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });

  test('delivered pickup order disappears from the ready list', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });
    await markOrderReady(request, seeded.orderId);

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/pickup');

      await page.getByTestId('pickup-search-input').fill(seeded.customerName);
      await expect(page.getByText(seeded.customerName)).toBeVisible({ timeout: 30_000 });

      await page.getByRole('button', { name: `✓ ${t.pickup.completeAndThank}` }).first().click();
      await expect(
        page.getByText(
          formatMessage(t.pickup.confirmDeliver, { count: 1, name: seeded.customerName }),
        ),
      ).toBeVisible();
      await page.getByRole('button', { name: t.pickup.deliver }).click();

      await expect(page.getByTestId('pickup-alert-success')).toContainText(t.pickup.orderComplete);
      await page.getByTestId('pickup-search-input').fill(seeded.customerName);
      await expect(page.getByText(seeded.customerName)).toHaveCount(0);
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });
});
