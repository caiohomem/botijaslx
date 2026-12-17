import { eq, inArray } from 'drizzle-orm';
import type { Guid } from '../../domain/ids';
import { cylinderHistory, cylinderRefs, cylinders, orders } from '../../db/schema';
import type { DbSession } from '../../infrastructure/session';
import { failure, success, type Result } from '../result';

/** Deletes the cylinder, its history and memberships, then any Open order left empty. */
export async function deleteCylinder(cylinderId: Guid, session: DbSession): Promise<Result> {
  const [row] = await session.exec
    .select({ id: cylinders.cylinderId })
    .from(cylinders)
    .where(eq(cylinders.cylinderId, cylinderId))
    .limit(1);
  if (row == null) {
    return failure('Botija não encontrada');
  }

  const refs = await session.exec
    .select({ orderId: cylinderRefs.orderId })
    .from(cylinderRefs)
    .where(eq(cylinderRefs.cylinderId, cylinderId));
  const affected = [...new Set(refs.map((ref) => ref.orderId.toLowerCase()))];

  await session.exec.delete(cylinderHistory).where(eq(cylinderHistory.cylinderId, cylinderId));
  await session.exec.delete(cylinderRefs).where(eq(cylinderRefs.cylinderId, cylinderId));
  await session.exec.delete(cylinders).where(eq(cylinders.cylinderId, cylinderId));

  if (affected.length > 0) {
    const rows = await session.exec.select().from(orders).where(inArray(orders.orderId, affected));
    const loaded = await session.trackOrders(rows);
    let removed = false;
    for (const order of loaded) {
      if (order.status === 'Open' && order.cylinders.length === 0) {
        session.orders.remove(order);
        removed = true;
      }
    }
    if (removed) {
      await session.saveChanges();
    }
  }

  return success();
}
