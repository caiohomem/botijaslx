import { test, expect } from '@playwright/test';
import { disposeSeededIntake, seedIntake } from './helpers/api';
import { loginAsOperator, waitForAppReady } from './helpers/auth';
import { cylinderLabel, formatMessage, t } from './helpers/messages';

test.describe('Filling — scan in queue', () => {
  test('marks cylinder ready and shows pt-PT success message', async ({ page, request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 1 });
    const cylinder = seeded.cylinders[0];

    try {
      await loginAsOperator(page);
      await waitForAppReady(page);
      await page.goto('/filling');

      await expect(page.getByText(seeded.customerName)).toBeVisible({ timeout: 30_000 });

      const scanInput = page.getByTestId('filling-scan-input');
      await scanInput.fill(cylinderLabel(cylinder.sequentialNumber));
      await page.getByRole('button', { name: 'OK' }).click();

      const expected = formatMessage(t.filling.marked, {
        cylinder: cylinderLabel(cylinder.sequentialNumber),
      });
      await expect(page.getByTestId('filling-alert-success')).toContainText(expected);

      await expect(page.getByText(seeded.customerName)).toHaveCount(0, { timeout: 15_000 });
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });
});