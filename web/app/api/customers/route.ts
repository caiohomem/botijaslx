import { bindBody, queryString } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { createCustomer, searchCustomers } from '@/lib/server/application/customers/commands';
import { created, json, apiRoute } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async (request) => {
  const { customers } = requestRepos();
  return json({ customers: await searchCustomers(queryString(request, 'query'), customers) });
});

export const POST = apiRoute(async (request) => {
  const body = await bindBody(request, { name: 'string', phone: 'string', phoneType: 'string' }, 'command');
  const result = await createCustomer(body, requestRepos().customers);
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return created(result.value, `${new URL(request.url).origin}/api/Customers/${result.value.customerId}`);
});
