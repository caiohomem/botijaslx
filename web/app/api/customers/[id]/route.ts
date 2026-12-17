import { problem, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { deleteCustomer } from '@/lib/server/application/customers/commands';
import { apiRoute, json, noContent } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

/** The .NET action is a stub that always answers 404. */
export const GET = apiRoute(async (_request, context: Context) => {
  routeGuid('id', context.params.id);
  return problem(404, 'Not Found');
});

export const DELETE = apiRoute(async (_request, context: Context) => {
  const id = routeGuid('id', context.params.id);
  const repos = requestRepos();
  const result = await deleteCustomer(id, repos);
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return noContent();
});
