import { queryString } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { getReadyForPickup } from '@/lib/server/application/pickup/getReadyForPickup';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async (request) => {
  const orders = await getReadyForPickup(queryString(request, 'search'), requestRepos());
  return json({ orders });
});
