import { routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { deliverCylinder } from '@/lib/server/application/pickup/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (_request, context: { params: { orderId: string; cylinderId: string } }) => {
  const result = await deliverCylinder(
    {
      orderId: routeGuid('orderId', context.params.orderId),
      cylinderId: routeGuid('cylinderId', context.params.cylinderId),
    },
    requestRepos(),
  );
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
