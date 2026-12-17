import { describe, expect, it } from 'vitest';
import { Cylinder } from '../../domain/cylinder';
import { newGuid, type Guid } from '../../domain/ids';
import { RefillOrder } from '../../domain/refillOrder';
import type { RefillOrderRepository } from '../../domain/repositories';
import { deleteEmptyOpenOrder } from './deleteEmptyOpenOrder';

const notImplemented = (): never => {
  throw new Error('Not implemented');
};

function inMemoryOrderRepository(order: RefillOrder): RefillOrderRepository {
  const orders = new Map<Guid, RefillOrder>([[order.orderId, order]]);
  return {
    add: async (o) => void orders.set(o.orderId, o),
    delete: async (o) => void orders.delete(o.orderId),
    findById: async (id) => orders.get(id) ?? null,
    findByCylinderId: notImplemented,
    findCurrentCylinderOrdersByCustomer: notImplemented,
    findOpenOrdersByCustomer: notImplemented,
    findAllByCustomer: notImplemented,
    findReadyForPickup: notImplemented,
    getReadyAtByOrder: notImplemented,
    saveChanges: async () => {},
    executeLocked: (_id, action) => action(),
  };
}

describe('deleteEmptyOpenOrder', () => {
  it('deletes an open order with no cylinders', async () => {
    const order = RefillOrder.create(newGuid());
    const repo = inMemoryOrderRepository(order);

    const result = await deleteEmptyOpenOrder({ orderId: order.orderId }, { orders: repo });

    expect(result.ok).toBe(true);
    expect(await repo.findById(order.orderId)).toBeNull();
  });

  it('rejects an order with cylinders', async () => {
    const order = RefillOrder.create(newGuid());
    order.addCylinder(Cylinder.create(1));
    const repo = inMemoryOrderRepository(order);

    const result = await deleteEmptyOpenOrder({ orderId: order.orderId }, { orders: repo });

    expect(result).toEqual({ ok: false, error: 'Pedido ainda tem botijas; não pode ser apagado' });
    expect(await repo.findById(order.orderId)).not.toBeNull();
  });

  it('rejects an order that is not open', async () => {
    const order = RefillOrder.create(newGuid());
    order.cancel('teste');
    const repo = inMemoryOrderRepository(order);

    const result = await deleteEmptyOpenOrder({ orderId: order.orderId }, { orders: repo });

    expect(result).toEqual({ ok: false, error: 'Só é possível apagar pedidos Open vazios' });
    expect(await repo.findById(order.orderId)).not.toBeNull();
  });

  it('reports a missing order', async () => {
    const repo = inMemoryOrderRepository(RefillOrder.create(newGuid()));

    const result = await deleteEmptyOpenOrder({ orderId: newGuid() }, { orders: repo });

    expect(result).toEqual({ ok: false, error: 'Pedido não encontrado' });
  });
});
