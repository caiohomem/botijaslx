import { newGuid, type Guid } from './ids';
import { now, type Instant } from './instant';

export const CYLINDER_EVENT_TYPES = [
  'Received',
  'LabelAssigned',
  'MarkedReady',
  'Delivered',
  'ProblemReported',
  'ActionUndone',
  'OrderCancelled',
] as const;
export type CylinderEventType = (typeof CYLINDER_EVENT_TYPES)[number];

export type CylinderHistoryEntry = {
  readonly id: Guid;
  readonly cylinderId: Guid;
  readonly eventType: CylinderEventType;
  readonly details: string | null;
  readonly orderId: Guid | null;
  readonly timestamp: Instant;
};

export function createHistoryEntry(
  cylinderId: Guid,
  eventType: CylinderEventType,
  options: { details?: string | null; orderId?: Guid | null } = {},
): CylinderHistoryEntry {
  return {
    id: newGuid(),
    cylinderId,
    eventType,
    details: options.details ?? null,
    orderId: options.orderId ?? null,
    timestamp: now(),
  };
}
