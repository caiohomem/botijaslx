import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/server/db';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(
  async () => {
    await getDb().execute(sql`select 1`);
    return json({ status: 'ok' });
  },
  { public: true },
);
