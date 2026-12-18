import { routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { deleteCylinder } from '@/lib/server/application/cylinders/deleteCylinder';
import { apiRoute, json, noContent } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const DELETE = apiRoute(async (_request, context: { params: { cylinderId: string } }) => {
  const result = await deleteCylinder(routeGuid('cylinderId', context.params.cylinderId), requestRepos().session);
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return noContent();
});
