import type { Guid } from './ids';

/**
 * Raised by entities as in the .NET model. Nothing dispatches them there either; they are
 * kept so entity behaviour (and its tests) stays one-to-one with the original.
 */
export type DomainEvent =
  | { type: 'CustomerCreated'; customerId: Guid; name: string; phone: string }
  | { type: 'OrderCreated'; orderId: Guid; customerId: Guid }
  | { type: 'OrderBecameReadyForPickup'; orderId: Guid; customerId: Guid; cylinderCount: number }
  | { type: 'OrderCompleted'; orderId: Guid; customerId: Guid }
  | { type: 'CylinderReceived'; cylinderId: Guid; labelToken: string | null }
  | { type: 'LabelAssigned'; cylinderId: Guid; labelToken: string }
  | { type: 'CylinderMarkedReady'; cylinderId: Guid }
  | { type: 'CylinderDelivered'; cylinderId: Guid };
