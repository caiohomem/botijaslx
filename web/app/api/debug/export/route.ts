import { exportDatabase } from '@/lib/server/application/debug/debugApi';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async () => json(await exportDatabase()));
