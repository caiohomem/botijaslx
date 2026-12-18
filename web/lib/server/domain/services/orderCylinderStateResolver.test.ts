import { describe, expect, it } from 'vitest';
import type { CylinderState } from '../cylinder';
import { createHistoryEntry, type CylinderEventType, type CylinderHistoryEntry } from '../cylinderHistoryEntry';
import { newGuid } from '../ids';
import { parseInstant } from '../instant';
import { resolveOrderCylinderState, tryResolveStateFromHistory } from './orderCylinderStateResolver';

describe('resolveOrderCylinderState', () => {
  it('uses the current cylinder state for an open order', () => {
    const orderId = newGuid();
    const history = [createHistoryEntry(newGuid(), 'Delivered', { orderId })];

    expect(resolveOrderCylinderState('Open', 'Received', history, orderId)).toBe('Received');
  });

  it('uses the current cylinder state for a ReadyForPickup order', () => {
    expect(resolveOrderCylinderState('ReadyForPickup', 'Ready', [], newGuid())).toBe('Ready');
  });

  it("uses the last history event of that order for a completed order", () => {
    const cylinderId = newGuid();
    const oldOrderId = newGuid();
    const newOrderId = newGuid();

    const history = [
      createHistoryEntry(cylinderId, 'Received', { orderId: oldOrderId }),
      createHistoryEntry(cylinderId, 'MarkedReady', { orderId: oldOrderId }),
      createHistoryEntry(cylinderId, 'Delivered', { orderId: oldOrderId }),
      // New cycle: must not affect the old order.
      createHistoryEntry(cylinderId, 'Received', { orderId: newOrderId }),
      createHistoryEntry(cylinderId, 'MarkedReady', { orderId: newOrderId }),
    ];

    // Current state belongs to the new cycle.
    expect(resolveOrderCylinderState('Completed', 'Ready', history, oldOrderId)).toBe('Delivered');
  });

  it('maps OrderCancelled to Delivered for a cancelled order', () => {
    const cylinderId = newGuid();
    const orderId = newGuid();
    const history = [
      createHistoryEntry(cylinderId, 'Received', { orderId }),
      createHistoryEntry(cylinderId, 'OrderCancelled', { orderId }),
    ];

    expect(resolveOrderCylinderState('Cancelled', 'Received', history, orderId)).toBe('Delivered');
  });

  it('ignores an undone MarkedReady', () => {
    const cylinderId = newGuid();
    const orderId = newGuid();
    const markedReady = createHistoryEntry(cylinderId, 'MarkedReady', { orderId });
    const received = createHistoryEntry(cylinderId, 'Received', { orderId });
    const undo = createHistoryEntry(cylinderId, 'ActionUndone', {
      details: `Ação desfeita: MarkedReady. ||UNDO:${markedReady.id}||`,
      orderId,
    });

    // Chronological order: Received, MarkedReady, Undo.
    const history = [received, markedReady, undo];

    expect(resolveOrderCylinderState('Completed', 'Ready', history, orderId)).toBe('Received');
  });

  it('falls back to Delivered for a completed order without history', () => {
    expect(resolveOrderCylinderState('Completed', 'Received', [], newGuid())).toBe('Delivered');
  });

  it('breaks timestamp ties by descending id, like ThenByDescending(h => h.Id)', () => {
    const cylinderId = newGuid();
    const orderId = newGuid();
    const timestamp = parseInstant('2026-08-04T10:00:00.123456Z');
    const entry = (id: string, eventType: CylinderEventType): CylinderHistoryEntry => ({
      id,
      cylinderId,
      eventType,
      details: null,
      orderId,
      timestamp,
    });

    const history = [
      entry('ffffffff-0000-0000-0000-000000000000', 'ProblemReported'),
      entry('00000000-0000-0000-0000-000000000001', 'MarkedReady'),
    ];

    expect(tryResolveStateFromHistory(history, orderId)).toBe('Problem');
    expect(tryResolveStateFromHistory([...history].reverse(), orderId)).toBe('Problem');
  });
});

describe('tryResolveStateFromHistory', () => {
  const cases: [CylinderEventType, CylinderState][] = [
    ['Received', 'Received'],
    ['MarkedReady', 'Ready'],
    ['Delivered', 'Delivered'],
    ['ProblemReported', 'Problem'],
    ['OrderCancelled', 'Delivered'],
  ];

  it.each(cases)('maps %s to %s', (eventType, expected) => {
    const orderId = newGuid();
    const history = [createHistoryEntry(newGuid(), eventType, { orderId })];

    expect(tryResolveStateFromHistory(history, orderId)).toBe(expected);
  });
});
