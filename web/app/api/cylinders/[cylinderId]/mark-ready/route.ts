import { routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { markCylinderReady } from '@/lib/server/application/cylinders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (_request, context: { params: { cylinderId: string } }) => {
  const result = await markCylinderReady(routeGuid('cylinderId', context.params.cylinderId), requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
