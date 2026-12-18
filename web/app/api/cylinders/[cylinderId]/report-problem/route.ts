import { bindBody, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { reportCylinderProblem } from '@/lib/server/application/cylinders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request, context: { params: { cylinderId: string } }) => {
  const cylinderId = routeGuid('cylinderId', context.params.cylinderId);
  const body = await bindBody(request, { type: 'string', notes: 'string' }, 'request');
  const result = await reportCylinderProblem({ cylinderId, problemType: body.type, notes: body.notes }, requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
