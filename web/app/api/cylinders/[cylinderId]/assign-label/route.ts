import { bindBody, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { assignLabel } from '@/lib/server/application/cylinders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request, context: { params: { cylinderId: string } }) => {
  const cylinderId = routeGuid('cylinderId', context.params.cylinderId);
  const body = await bindBody(request, { qrToken: 'string' }, 'request');
  const result = await assignLabel({ cylinderId, qrToken: body.qrToken }, requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
