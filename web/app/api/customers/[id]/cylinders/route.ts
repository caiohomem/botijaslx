import { routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { getCustomerCylinders } from '@/lib/server/application/customers/getCustomerCylinders';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async (_request, context: { params: { id: string } }) => {
  const result = await getCustomerCylinders(routeGuid('id', context.params.id), requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
