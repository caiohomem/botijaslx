import { ValidationFailure } from '@/lib/server/api/binding';
import { importDatabase } from '@/lib/server/application/debug/debugApi';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request) => {
  const text = await request.text();
  if (text.trim() === '') {
    throw new ValidationFailure({
      '': ['A non-empty request body is required.'],
      snapshot: ['The snapshot field is required.'],
    });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ValidationFailure({
      $: ['The JSON value could not be parsed.'],
      snapshot: ['The snapshot field is required.'],
    });
  }
  const body = (parsed ?? {}) as Record<string, unknown>;
  const list = (key: string) => (Array.isArray(body[key]) ? (body[key] as Record<string, unknown>[]) : null);
  return json(
    await importDatabase({
      customers: list('customers'),
      orders: list('orders'),
      cylinderRefs: list('cylinderRefs'),
      cylinders: list('cylinders'),
      cylinderHistory: list('cylinderHistory'),
      appSettings: list('appSettings'),
    }),
  );
});
