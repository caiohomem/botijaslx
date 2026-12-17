import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { HttpError, apiRoute, json } from './http';

const ok = apiRoute(async () => json({ ok: true }));

function request(headers: Record<string, string> = {}) {
  return new Request('http://localhost/api/test', { headers });
}

function enable() {
  vi.stubEnv('INTERNAL_API_ENABLED', 'true');
  vi.stubEnv('DATABASE_URL', 'postgres://user:pass@localhost:5432/db');
  vi.stubEnv('API_KEY', 'secret');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('apiRoute', () => {
  it('returns 503 when nothing is configured, as in production today', async () => {
    vi.stubEnv('INTERNAL_API_ENABLED', '');
    vi.stubEnv('DATABASE_URL', '');

    const response = await ok(request({ 'x-api-key': 'secret' }), {});

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Internal API is disabled' });
  });

  it('stays disabled when DATABASE_URL is set without the flag', async () => {
    vi.stubEnv('INTERNAL_API_ENABLED', '');
    vi.stubEnv('DATABASE_URL', 'postgres://user:pass@localhost:5432/db');

    const response = await ok(request(), {});

    expect(response.status).toBe(503);
  });

  it('stays disabled when the flag is set without DATABASE_URL', async () => {
    vi.stubEnv('INTERNAL_API_ENABLED', 'true');
    vi.stubEnv('DATABASE_URL', '');

    const response = await ok(request(), {});

    expect(response.status).toBe(503);
  });

  it('rejects a missing or wrong API key', async () => {
    enable();

    expect((await ok(request(), {})).status).toBe(401);
    expect((await ok(request({ 'x-api-key': 'nope' }), {})).status).toBe(401);
  });

  it('returns 503 when no API key is configured', async () => {
    enable();
    vi.stubEnv('API_KEY', '');

    const response = await ok(request({ 'x-api-key': '' }), {});

    expect(response.status).toBe(503);
  });

  it('runs the handler with a valid key', async () => {
    enable();

    const response = await ok(request({ 'x-api-key': 'secret' }), {});

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('lets public routes through without a key', async () => {
    enable();
    const route = apiRoute(async () => json({ status: 'ok' }), { public: true });

    expect((await route(request(), {})).status).toBe(200);
  });

  it('maps errors to { error } bodies', async () => {
    enable();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const headers = { 'x-api-key': 'secret' };

    const notFound = apiRoute(async () => {
      throw new HttpError(404, 'Pedido não encontrado');
    });
    const invalid = apiRoute(async () => {
      z.object({ name: z.string({ error: 'Nome obrigatório' }) }).parse({});
      return json({});
    });
    const crash = apiRoute(async () => {
      throw new Error('boom');
    });

    const r404 = await notFound(request(headers), {});
    const r400 = await invalid(request(headers), {});
    const r500 = await crash(request(headers), {});

    expect([r404.status, await r404.json()]).toEqual([404, { error: 'Pedido não encontrado' }]);
    expect([r400.status, await r400.json()]).toEqual([400, { error: 'Nome obrigatório' }]);
    expect([r500.status, await r500.json()]).toEqual([500, { error: 'boom' }]);
  });
});
