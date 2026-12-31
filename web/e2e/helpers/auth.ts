import type { Page } from '@playwright/test';

const OPERATOR_USER = process.env.NEXT_PUBLIC_AUTH_USER ?? 'oficina';
const OPERATOR_PASS = process.env.NEXT_PUBLIC_AUTH_PASS ?? 'oficina';

export async function loginAsOperator(page: Page): Promise<void> {
  await page.goto('/login');
  await waitForAppReady(page);
  const username = page.locator('#username');
  await username.waitFor({ state: 'visible', timeout: 60_000 });
  await username.fill(OPERATOR_USER);
  await page.locator('#password').fill(OPERATOR_PASS);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('/');
}

export async function waitForAppReady(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const text = document.body.textContent ?? '';
    return !text.includes('A iniciar servidor') && !text.includes('Carregando...');
  }, { timeout: 120_000 });
}