import { problem, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { deleteEmptyOpenOrder } from '@/lib/server/application/orders/deleteEmptyOpenOrder';
import { apiRoute, json, noContent } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

type Context = { params: { orderId: string } };

/** The .NET action is a stub that always answers 404. The parameter is named `id`. */
export const GET = apiRoute(async (_request, context: Context) => {
  routeGuid('id', context.params.orderId);
  return problem(404, 'Not Found');
});

export const DELETE = apiRoute(async (_request, context: Context) => {
  const orderId = routeGuid('orderId', context.params.orderId);
  const result = await deleteEmptyOpenOrder({ orderId }, requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return noContent();
});
