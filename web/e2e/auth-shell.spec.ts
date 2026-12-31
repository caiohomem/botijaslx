import { test, expect } from '@playwright/test';
import { loginAsAdmin, loginAsOperator, waitForAppReady } from './helpers/auth';
import { t } from './helpers/messages';

test.describe('Auth and shell', () => {
  test('invalid login shows pt-PT invalid credentials', async ({ page }) => {
    await page.goto('/login');
    await waitForAppReady(page);
    await page.locator('#username').fill('oficina');
    await page.locator('#password').fill('wrong-password');
    await page.getByRole('button', { name: t.auth.login }).click();

    await expect(page.getByText(t.auth.invalidCredentials)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('unauthenticated visit to /filling redirects to /login', async ({ page }) => {
    await page.goto('/filling');
    await waitForAppReady(page);
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('#username')).toBeVisible();
  });

  test('home page shows In / Enchimento / Out after operator login', async ({ page }) => {
    await loginAsOperator(page);
    await waitForAppReady(page);

    await expect(page.getByRole('heading', { name: t.common.appName })).toBeVisible();
    await expect(page.getByRole('link', { name: t.navigation.delivery }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: t.navigation.filling }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: t.navigation.pickup }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: t.navigation.business })).toHaveCount(0);
  });

  test('logout returns to login', async ({ page }) => {
    await loginAsOperator(page);
    await waitForAppReady(page);
    await page.getByRole('button', { name: t.auth.logout }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('#username')).toBeVisible();
  });

  test('operator visiting /business is sent home', async ({ page }) => {
    await loginAsOperator(page);
    await waitForAppReady(page);
    await page.goto('/business');
    await waitForAppReady(page);
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: t.business.title })).toHaveCount(0);
  });

  test('admin login can open Negócio', async ({ page }) => {
    await loginAsAdmin(page);
    await waitForAppReady(page);
    await expect(page.getByRole('link', { name: t.navigation.business }).first()).toBeVisible();
    await page.goto('/business');
    await waitForAppReady(page);
    await expect(page.getByRole('heading', { name: t.business.title })).toBeVisible({ timeout: 30_000 });
  });
});
