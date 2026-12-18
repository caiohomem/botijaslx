import type { CylinderState } from '../cylinder';
import type { CylinderEventType, CylinderHistoryEntry } from '../cylinderHistoryEntry';
import { compareGuids, sameGuid, type Guid } from '../ids';
import { compareInstants } from '../instant';
import type { RefillOrderStatus } from '../refillOrder';
import { activeEvents } from './cylinderHistoryUndo';

const STATE_BY_EVENT: Partial<Record<CylinderEventType, CylinderState>> = {
  Received: 'Received',
  MarkedReady: 'Ready',
  Delivered: 'Delivered',
  ProblemReported: 'Problem',
  OrderCancelled: 'Delivered',
};

/**
 * A cylinder's state as seen from one order. Active orders use the cylinder's current
 * state; closed orders replay that order's history, because the cylinder may have moved
 * on to a new cycle since.
 */
export function resolveOrderCylinderState(
  orderStatus: RefillOrderStatus,
  currentCylinderState: CylinderState,
  cylinderHistory: Iterable<CylinderHistoryEntry>,
  orderId: Guid,
): CylinderState {
  if (orderStatus === 'Open' || orderStatus === 'ReadyForPickup') {
    return currentCylinderState;
  }

  // Closed orders without events carrying the OrderId (legacy data) ended their cycle.
  return tryResolveStateFromHistory(cylinderHistory, orderId) ?? 'Delivered';
}

export function tryResolveStateFromHistory(
  cylinderHistory: Iterable<CylinderHistoryEntry>,
  orderId: Guid,
): CylinderState | null {
  const latest = activeEvents(cylinderHistory)
    .filter((entry) => sameGuid(entry.orderId, orderId) && STATE_BY_EVENT[entry.eventType] != null)
    .sort((a, b) => compareInstants(b.timestamp, a.timestamp) || compareGuids(b.id, a.id))[0];

  return latest ? STATE_BY_EVENT[latest.eventType]! : null;
}
