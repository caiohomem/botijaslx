import { createHistoryEntry, type CylinderEventType, type CylinderHistoryEntry } from '../../domain/cylinderHistoryEntry';
import { ArgumentError, InvalidOperationError } from '../../domain/errors';
import { sameGuid, type Guid } from '../../domain/ids';
import { jsonDate } from '../../domain/instant';
import { RefillOrder } from '../../domain/refillOrder';
import type {
  CustomerRepository,
  CylinderHistoryRepository,
  CylinderRepository,
  RefillOrderRepository,
} from '../../domain/repositories';
import { activeEvents, UNDO_MARKER } from '../../domain/services/cylinderHistoryUndo';
import { LabelToken } from '../../domain/valueObjects';
import { findCylinderByScan } from '../orders/scan';
import { failure, success, type Result } from '../result';
import type { Cylinder } from '../../domain/cylinder';

type Deps = {
  orders: RefillOrderRepository;
  cylinders: CylinderRepository;
  history: CylinderHistoryRepository;
  customers: CustomerRepository;
};

const UNDOABLE: CylinderEventType[] = ['MarkedReady', 'Delivered', 'ProblemReported'];

function invalidMessage(error: unknown): string | null {
  return error instanceof InvalidOperationError ? error.message : null;
}

export type FillingResultDto = {
  cylinderId: Guid;
  state: string;
  orderId: Guid;
  orderStatus: string;
  totalCylindersInOrder: number;
  readyCylindersInOrder: number;
  isOrderComplete: boolean;
  wasAlreadyReady: boolean;
  customerPendingCylinders: number;
  notifyCylinderCount: number;
};

export async function markCylinderReady(cylinderId: Guid, deps: Deps): Promise<Result<FillingResultDto>> {
  if ((await deps.cylinders.findById(cylinderId)) == null) {
    return failure('Botija não encontrada');
  }
  const probeOrder = await deps.orders.findByCylinderId(cylinderId);
  if (probeOrder == null) {
    return failure('Pedido não encontrado para esta botija');
  }

  let result: Result<FillingResultDto> | null = null;
  await deps.orders.executeLocked(probeOrder.orderId, async () => {
    result = await markReadyLocked(cylinderId, deps);
  });
  return result ?? failure('Pedido não encontrado para esta botija');
}

async function markReadyLocked(cylinderId: Guid, deps: Deps): Promise<Result<FillingResultDto>> {
  const cylinder = await deps.cylinders.findById(cylinderId);
  if (cylinder == null) {
    return failure('Botija não encontrada');
  }
  const order = await deps.orders.findByCylinderId(cylinderId);
  if (order == null) {
    return failure('Pedido não encontrado para esta botija');
  }
  if (order.status !== 'Open') {
    return failure(`Pedido não está aberto para enchimento. Estado atual: ${order.status}`);
  }
  if (order.cylinders.every((ref) => !sameGuid(ref.cylinderId, cylinderId))) {
    return failure('Botija não pertence ao pedido aberto');
  }

  const wasAlreadyReady = RefillOrder.isCylinderReadyForPickup(cylinder.state);
  if (!wasAlreadyReady) {
    try {
      cylinder.markAsReady();
    } catch (error) {
      const message = invalidMessage(error);
      if (message) {
        return failure(message);
      }
      throw error;
    }
    await deps.history.add(
      createHistoryEntry(cylinder.cylinderId, 'MarkedReady', { details: 'Botija marcada como cheia', orderId: order.orderId }),
    );
  }

  const orderCylinders = await deps.cylinders.findByOrderId(order.orderId);
  order.recalculateStatus(orderCylinders);
  await deps.cylinders.saveChanges();
  await deps.orders.saveChanges();
  await deps.history.saveChanges();

  const readyCylinders = orderCylinders.filter((item) => RefillOrder.isCylinderReadyForPickup(item.state)).length;
  const customerPendingCylinders = await deps.cylinders.countPendingByCustomer(order.customerId);
  let notifyCylinderCount = orderCylinders.length;
  const status = order.status as string;
  if (status === 'ReadyForPickup' && customerPendingCylinders === 0) {
    notifyCylinderCount = await deps.cylinders.countReadyForPickupByCustomer(order.customerId);
    if (notifyCylinderCount <= 0) {
      notifyCylinderCount = orderCylinders.length;
    }
  }

  return success({
    cylinderId: cylinder.cylinderId,
    state: cylinder.state,
    orderId: order.orderId,
    orderStatus: order.status,
    totalCylindersInOrder: orderCylinders.length,
    readyCylindersInOrder: readyCylinders,
    isOrderComplete: status === 'ReadyForPickup',
    wasAlreadyReady,
    customerPendingCylinders,
    notifyCylinderCount,
  });
}

export type BatchReadyResult = {
  orderId: Guid;
  markedCount: number;
  isOrderComplete: boolean;
  totalCylindersInOrder: number;
  customerPendingCylinders: number;
  notifyCylinderCount: number;
};

export async function markCylindersReadyBatch(orderId: Guid, deps: Deps): Promise<Result<BatchReadyResult>> {
  if ((await deps.orders.findById(orderId)) == null) {
    return failure('Order not found');
  }
  let result: Result<BatchReadyResult> | null = null;
  await deps.orders.executeLocked(orderId, async () => {
    result = await markBatchLocked(orderId, deps);
  });
  return result ?? failure('Order not found');
}

async function markBatchLocked(orderId: Guid, deps: Deps): Promise<Result<BatchReadyResult>> {
  const order = await deps.orders.findById(orderId);
  if (order == null) {
    return failure('Order not found');
  }
  const cylinderIds = order.cylinders.map((ref) => ref.cylinderId);
  if (cylinderIds.length === 0) {
    return failure('No cylinders to mark as ready in this order');
  }

  let markedCount = 0;
  for (const cylinderId of cylinderIds) {
    const cylinder = await deps.cylinders.findById(cylinderId);
    if (cylinder == null) {
      continue;
    }
    try {
      if (!RefillOrder.isCylinderReadyForPickup(cylinder.state)) {
        cylinder.markAsReady();
        markedCount++;
        await deps.history.add(
          createHistoryEntry(cylinder.cylinderId, 'MarkedReady', {
            details: 'Botija marcada como cheia (lote)',
            orderId: order.orderId,
          }),
        );
      }
    } catch (error) {
      if (!(error instanceof InvalidOperationError)) {
        throw error;
      }
    }
  }

  const orderCylinders = await deps.cylinders.findByOrderId(order.orderId);
  if (
    markedCount === 0 &&
    orderCylinders.every((cylinder) => RefillOrder.isCylinderReadyForPickup(cylinder.state)) &&
    order.status === 'ReadyForPickup'
  ) {
    return failure('No cylinders to mark as ready in this order');
  }

  order.recalculateStatus(orderCylinders);
  await deps.cylinders.saveChanges();
  await deps.orders.saveChanges();
  await deps.history.saveChanges();

  const isOrderComplete = order.status === 'ReadyForPickup';
  const customerPendingCylinders = await deps.cylinders.countPendingByCustomer(order.customerId);
  let notifyCylinderCount = order.cylinders.length;
  if (isOrderComplete && customerPendingCylinders === 0) {
    notifyCylinderCount = await deps.cylinders.countReadyForPickupByCustomer(order.customerId);
    if (notifyCylinderCount <= 0) {
      notifyCylinderCount = order.cylinders.length;
    }
  }

  return success({
    orderId: order.orderId,
    markedCount,
    isOrderComplete,
    totalCylindersInOrder: order.cylinders.length,
    customerPendingCylinders,
    notifyCylinderCount,
  });
}

export async function reportCylinderProblem(
  command: { cylinderId: Guid; problemType: string; notes: string },
  deps: Deps,
): Promise<Result<{ cylinderId: Guid; state: string; problemType: string; notes: string }>> {
  const cylinder = await deps.cylinders.findById(command.cylinderId);
  if (cylinder == null) {
    return failure('Botija não encontrada');
  }

  const fullNotes = `[${command.problemType}] ${command.notes}`;
  try {
    cylinder.reportProblem(fullNotes);
  } catch (error) {
    if (error instanceof ArgumentError) {
      return failure(error.message);
    }
    throw error;
  }

  await deps.history.add(createHistoryEntry(cylinder.cylinderId, 'ProblemReported', { details: fullNotes }));
  const order = await deps.orders.findByCylinderId(command.cylinderId);
  if (order != null) {
    order.recalculateStatus(await deps.cylinders.findByOrderId(order.orderId));
  }
  await deps.cylinders.saveChanges();
  await deps.orders.saveChanges();
  await deps.history.saveChanges();
  return success({
    cylinderId: cylinder.cylinderId,
    state: cylinder.state,
    problemType: command.problemType,
    notes: command.notes,
  });
}

export async function assignLabel(
  command: { cylinderId: Guid; qrToken: string },
  deps: Pick<Deps, 'cylinders' | 'history'>,
): Promise<Result<{ cylinderId: Guid; labelToken: string; previousLabelToken: string | null }>> {
  const cylinder = await deps.cylinders.findById(command.cylinderId);
  if (cylinder == null) {
    return failure('Botija não encontrada');
  }

  const labelToken = LabelToken.create(command.qrToken);
  const existing = await deps.cylinders.findByLabelToken(labelToken);
  if (existing != null && !sameGuid(existing.cylinderId, command.cylinderId)) {
    return failure('Esta etiqueta já está em uso por outra botija');
  }

  const previousLabel = cylinder.labelToken?.value ?? null;
  cylinder.assignLabel(labelToken);
  const details = previousLabel != null ? `Etiqueta alterada: ${previousLabel} → ${command.qrToken}` : `Etiqueta atribuída: ${command.qrToken}`;
  await deps.history.add(createHistoryEntry(cylinder.cylinderId, 'LabelAssigned', { details }));
  await deps.cylinders.saveChanges();
  await deps.history.saveChanges();
  return success({ cylinderId: cylinder.cylinderId, labelToken: cylinder.labelToken!.value, previousLabelToken: previousLabel });
}

function historyItem(entry: CylinderHistoryEntry) {
  return {
    id: entry.id,
    eventType: entry.eventType,
    details: entry.details,
    orderId: entry.orderId,
    timestamp: jsonDate(entry.timestamp),
  };
}

async function cylinderHistoryDto(cylinder: Cylinder, deps: Deps) {
  const history = await deps.history.getByCylinderId(cylinder.cylinderId);
  const order = await deps.orders.findByCylinderId(cylinder.cylinderId);
  const customer = order == null ? null : await deps.customers.findById(order.customerId);
  return {
    cylinderId: cylinder.cylinderId,
    sequentialNumber: cylinder.sequentialNumber,
    labelToken: cylinder.labelToken?.value ?? null,
    state: cylinder.state,
    createdAt: jsonDate(cylinder.createdAt),
    currentOrderId: order?.orderId ?? null,
    currentOrderStatus: order?.status ?? null,
    fulfillmentMethod: order?.fulfillmentMethod ?? null,
    shippedAt: order?.shippedAt ? jsonDate(order.shippedAt) : null,
    customerName: customer?.name ?? null,
    customerPhone: customer?.phone.value ?? null,
    history: history.map(historyItem),
  };
}

export async function getCylinderHistory(cylinderId: Guid, deps: Deps) {
  const cylinder = await deps.cylinders.findById(cylinderId);
  if (cylinder == null) {
    return failure('Botija não encontrada');
  }
  return success(await cylinderHistoryDto(cylinder, deps));
}

export async function getCylinderByToken(qrToken: string, deps: Deps) {
  const cylinder = await findCylinderByScan(qrToken, deps.cylinders);
  if (cylinder == null) {
    return failure('Botija não encontrada');
  }
  return success(await cylinderHistoryDto(cylinder, deps));
}

export async function getFillingQueue(cylinders: CylinderRepository) {
  const items = await cylinders.getFillingQueue();
  return items.map((item) => ({ ...item, receivedAt: jsonDate(item.receivedAt) }));
}

export async function getProblemCylinders(cylinders: CylinderRepository) {
  const items = await cylinders.getProblemCylinders();
  return items.map((item) => ({ ...item, createdAt: jsonDate(item.createdAt) }));
}

export async function undoHistoryAction(
  command: { cylinderId: Guid; historyEntryId: Guid; comment: string },
  deps: Deps,
): Promise<
  Result<{
    cylinderId: Guid;
    state: string;
    orderId: Guid | null;
    orderStatus: string | null;
    undoneEventType: string;
    restoredEventType: string;
  }>
> {
  if (command.comment.trim() === '') {
    return failure('Observação é obrigatória');
  }
  const cylinder = await deps.cylinders.findById(command.cylinderId);
  if (cylinder == null) {
    return failure('Botija não encontrada');
  }
  const historyEntry = await deps.history.findById(command.historyEntryId);
  if (historyEntry == null || !sameGuid(historyEntry.cylinderId, command.cylinderId)) {
    return failure('Ação de histórico não encontrada');
  }
  if (!UNDOABLE.includes(historyEntry.eventType)) {
    return failure('Esta ação não pode ser desfeita');
  }

  const active = activeEvents(await deps.history.getByCylinderId(command.cylinderId));
  const latest = active.find((entry) => UNDOABLE.includes(entry.eventType));
  if (latest == null || !sameGuid(latest.id, command.historyEntryId)) {
    return failure('Só é possível desfazer a ação ativa mais recente da botija');
  }

  const order = await deps.orders.findByCylinderId(command.cylinderId);
  const previous = active.slice(active.findIndex((entry) => sameGuid(entry.id, command.historyEntryId)) + 1)[0];
  restoreCylinder(cylinder, previous);
  if (order != null) {
    order.recalculateStatus(await deps.cylinders.findByOrderId(order.orderId));
  }

  const restoredEventType = previous?.eventType ?? 'Received';
  const details =
    `Ação desfeita: ${historyEntry.eventType}. ` +
    `Estado restaurado para: ${restoredEventType}. ` +
    `Observação: ${command.comment.trim()} ${UNDO_MARKER}${historyEntry.id}||`;
  await deps.history.add(
    createHistoryEntry(cylinder.cylinderId, 'ActionUndone', {
      details,
      orderId: order?.orderId ?? historyEntry.orderId,
    }),
  );
  await deps.cylinders.saveChanges();
  if (order != null) {
    await deps.orders.saveChanges();
  }
  await deps.history.saveChanges();

  return success({
    cylinderId: cylinder.cylinderId,
    state: cylinder.state,
    orderId: order?.orderId ?? null,
    orderStatus: order?.status ?? null,
    undoneEventType: historyEntry.eventType,
    restoredEventType,
  });
}

function restoreCylinder(cylinder: Cylinder, previous: CylinderHistoryEntry | undefined): void {
  switch (previous?.eventType) {
    case 'Delivered':
      cylinder.markAsReady();
      cylinder.markAsDelivered();
      break;
    case 'MarkedReady':
      cylinder.revertToReady();
      break;
    case 'ProblemReported':
      cylinder.revertToProblem(previous.details);
      break;
    default:
      cylinder.revertToReceived();
      break;
  }
}
