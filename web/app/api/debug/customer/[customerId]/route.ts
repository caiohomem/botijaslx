import { routeGuid } from '@/lib/server/api/binding';
import { customerSnapshot } from '@/lib/server/application/debug/debugApi';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async (_request, context: { params: { customerId: string } }) =>
  json(await customerSnapshot(routeGuid('customerId', context.params.customerId))),
);
