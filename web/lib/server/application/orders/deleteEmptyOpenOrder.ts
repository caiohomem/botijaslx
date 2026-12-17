import type { Guid } from '../../domain/ids';
import type { RefillOrderRepository } from '../../domain/repositories';
import { failure, success, type Result } from '../result';

export type DeleteEmptyOpenOrderCommand = { orderId: Guid };

export async function deleteEmptyOpenOrder(
  command: DeleteEmptyOpenOrderCommand,
  deps: { orders: RefillOrderRepository },
): Promise<Result> {
  const order = await deps.orders.findById(command.orderId);
  if (order == null) {
    return failure('Pedido não encontrado');
  }

  if (order.status !== 'Open') {
    return failure('Só é possível apagar pedidos Open vazios');
  }

  if (order.cylinders.length > 0) {
    return failure('Pedido ainda tem botijas; não pode ser apagado');
  }

  await deps.orders.delete(order);
  await deps.orders.saveChanges();
  return success();
}
