import { routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { markOrderNotified } from '@/lib/server/application/pickup/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (_request, context: { params: { orderId: string } }) => {
  const result = await markOrderNotified(routeGuid('orderId', context.params.orderId), requestRepos().orders);
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
