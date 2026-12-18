import { queryInt } from '@/lib/server/api/binding';
import { getBusinessOverview } from '@/lib/server/application/business/overview';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async (request) => json(await getBusinessOverview(queryInt(request, 'days', 30))));
