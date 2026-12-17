import { describe, expect, it } from 'vitest';
import { parseInstant } from '../instant';
import { resolveCylinderReceivedAt } from './cylinderReceivedAt';

describe('resolveCylinderReceivedAt', () => {
  it('prefers the Received event over the order creation', () => {
    const receivedAt = parseInstant('2026-08-04T10:00:00Z');
    const orderCreatedAt = parseInstant('2026-01-01T08:00:00Z');

    expect(resolveCylinderReceivedAt(receivedAt, orderCreatedAt)).toBe(receivedAt);
  });

  it('falls back to the order creation when the event is missing', () => {
    const orderCreatedAt = parseInstant('2026-08-04T09:30:00Z');

    expect(resolveCylinderReceivedAt(null, orderCreatedAt)).toBe(orderCreatedAt);
  });

  it("does not use an old cylinder's creation date", () => {
    // Cylinder created months ago, received today: without the event, today's order wins.
    const orderCreatedAt = parseInstant('2026-08-04T11:00:00Z');
    const oldCylinderCreatedAt = parseInstant('2025-11-02T15:00:00Z');

    const result = resolveCylinderReceivedAt(null, orderCreatedAt);

    expect(result).toBe(orderCreatedAt);
    expect(result).not.toBe(oldCylinderCreatedAt);
  });
});
