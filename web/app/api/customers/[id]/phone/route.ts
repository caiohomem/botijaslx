import { bindBody, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { updateCustomerPhone } from '@/lib/server/application/customers/commands';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const PUT = apiRoute(async (request, context: { params: { id: string } }) => {
  const id = routeGuid('id', context.params.id);
  const body = await bindBody(request, { phone: 'string', phoneType: 'string' }, 'request');
  const result = await updateCustomerPhone(
    { customerId: id, phone: body.phone, phoneType: body.phoneType },
    requestRepos().customers,
  );
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
