import { test, expect } from '@playwright/test';
import {
  disposeSeededIntake,
  markOrderReady,
  scanCylinder,
  seedIntake,
} from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { cylinderLabel, formatMessage, t } from './helpers/messages';

test.describe('Filling — off-queue duplicate scan', () => {
  test('shows «já marcada» after order is ReadyForPickup (regression PR #48)', async ({
    page,
    request,
  }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });
    const cylinder = seeded.cylinders[0];

    try {
      await markOrderReady(request, seeded.orderId);

      const scan = await scanCylinder(request, cylinderLabel(cylinder.sequentialNumber));
      expect(scan.state).toBe('Ready');
      expect(scan.currentOrderStatus).toBe('ReadyForPickup');

      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/filling');

      const scanInput = page.getByTestId('filling-scan-input');
      await expect(scanInput).toBeVisible({ timeout: 30_000 });

      await scanInput.fill(cylinderLabel(cylinder.sequentialNumber));
      await page.getByRole('button', { name: 'OK' }).click();

      const expected = formatMessage(t.filling.scanLocationWithCustomer, {
        cylinder: cylinderLabel(cylinder.sequentialNumber),
        state: t.cylinder.status.ready,
        queue: t.filling.queuePickup,
        orderStatus: t.order.status.readyForPickup,
        name: seeded.customerName,
      });
      await expect(page.getByTestId('filling-alert-success')).toHaveText(expected);
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });
});