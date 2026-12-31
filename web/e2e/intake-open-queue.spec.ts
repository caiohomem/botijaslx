import { test, expect } from '@playwright/test';
import { disposeSeededIntake, getFillingQueue, scanCylinder, seedIntake } from './helpers/api';
import { t } from './helpers/messages';

test.describe('Intake — Open order in filling queue', () => {
  test('intake leaves order Open and cylinders appear on filling queue API', async ({ request }) => {
    const seeded = await seedIntake(request, { newCylinderCount: 2, customerName: 'E2E Intake Open' });

    try {
      const queue = await getFillingQueue(request);
      const inQueue = queue.cylinders.filter((c) => c.orderId === seeded.orderId);
      expect(inQueue.length).toBe(2);

      const first = seeded.cylinders[0];
      const scan = await scanCylinder(request, String(first.sequentialNumber));
      expect(scan.currentOrderStatus).toBe('Open');
      expect(scan.state).toBe('Received');

      expect(t.order.status.open).toBe('Aberto');
    } finally {
      await disposeSeededIntake(request, seeded);
    }
  });
});