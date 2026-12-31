import type { Page } from '@playwright/test';

const OPERATOR_USER = process.env.NEXT_PUBLIC_AUTH_USER ?? 'oficina';
const OPERATOR_PASS = process.env.NEXT_PUBLIC_AUTH_PASS ?? 'oficina';
const ADMIN_USER = process.env.NEXT_PUBLIC_ADMIN_USER ?? 'goncalo';
const ADMIN_PASS = process.env.NEXT_PUBLIC_ADMIN_PASS ?? 'marrocosoffroad';

export async function loginAsOperator(page: Page): Promise<void> {
  await loginWithCredentials(page, OPERATOR_USER, OPERATOR_PASS);
}

export async function loginAsAdmin(page: Page): Promise<void> {
  await loginWithCredentials(page, ADMIN_USER, ADMIN_PASS);
}

export async function loginWithCredentials(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await page.goto('/login');
  await waitForAppReady(page);
  const usernameInput = page.locator('#username');
  await usernameInput.waitFor({ state: 'visible', timeout: 60_000 });
  await usernameInput.fill(username);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('/');
}

export async function waitForAppReady(page: Page): Promise<void> {
  const ready = () =>
    page.waitForFunction(() => {
      const text = document.body.textContent ?? '';
      return !text.includes('A iniciar servidor') && !text.includes('Carregando...');
    }, { timeout: 45_000 });

  try {
    await ready();
  } catch {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready();
  }
}
