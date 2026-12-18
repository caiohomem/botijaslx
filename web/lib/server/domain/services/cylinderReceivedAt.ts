import type { Instant } from '../instant';

/**
 * Reception time of the current cycle, not the cylinder's original creation. Prefers the
 * order's Received event; legacy data without it falls back to the order's creation,
 * never to the old CreatedAt of a reused cylinder.
 */
export function resolveCylinderReceivedAt(receivedEventAt: Instant | null, orderCreatedAt: Instant): Instant {
  return receivedEventAt ?? orderCreatedAt;
}
