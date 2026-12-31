import type { Locator, Page } from '@playwright/test';

export function fillingOrderCard(page: Page, customerName: string): Locator {
  return page.locator('div.border.rounded-lg.overflow-hidden').filter({ hasText: customerName });
}

export function pickupOrderCard(page: Page, customerName: string): Locator {
  return page.locator('div.border.rounded-lg.overflow-hidden').filter({ hasText: customerName });
}
