import { test, expect } from '@playwright/test';
import { disposeSeededIntake, seedIntake } from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { t } from './helpers/messages';

test.describe('Filling queue — fulfillment labels', () => {
  test('shows Recolha and Envio badges for pickup vs shipping orders', async ({ page, request }) => {
    const pickup = await seedIntake(request, {
      newCylinderCount: 1,
      fulfillmentMethod: 'Pickup',
      customerName: 'E2E Fila Recolha',
    });
    const shipping = await seedIntake(request, {
      newCylinderCount: 1,
      fulfillmentMethod: 'Shipping',
      customerName: 'E2E Fila Envio',
    });

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/filling');

      await expect(page.getByText('E2E Fila Recolha')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText('E2E Fila Envio')).toBeVisible();

      await expect(page.getByText(t.pickup.filters.pickup).first()).toBeVisible();
      await expect(page.getByText(t.pickup.filters.shipping).first()).toBeVisible();
    } finally {
      await disposeSeededIntake(request, pickup);
      await disposeSeededIntake(request, shipping);
    }
  });
});