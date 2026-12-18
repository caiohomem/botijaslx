import { describe, expect, it } from 'vitest';
import { createHistoryEntry } from '../cylinderHistoryEntry';
import { newGuid } from '../ids';
import { activeEvents, extractUndoneIds, UNDO_MARKER } from './cylinderHistoryUndo';

describe('CylinderHistoryUndo', () => {
  it('reads the marker from Details', () => {
    const markedReadyId = newGuid();
    const undo = createHistoryEntry(newGuid(), 'ActionUndone', {
      details: `Ação desfeita: MarkedReady. Observação: erro ${UNDO_MARKER}${markedReadyId}||`,
    });

    const undone = extractUndoneIds([undo]);

    expect(undone.has(markedReadyId)).toBe(true);
  });

  it('accepts any Guid format .NET parses, in any case', () => {
    const id = newGuid();
    const undone = extractUndoneIds([
      { eventType: 'ActionUndone', details: `${UNDO_MARKER}{${id.toUpperCase()}}||` },
      { eventType: 'ActionUndone', details: `${UNDO_MARKER}not-a-guid||` },
      { eventType: 'ActionUndone', details: `${UNDO_MARKER}${newGuid()}` },
      { eventType: 'MarkedReady', details: `${UNDO_MARKER}${newGuid()}||` },
    ]);

    expect([...undone]).toEqual([id]);
  });

  it('excludes the undone MarkedReady and the undo entry from active events', () => {
    const cylinderId = newGuid();
    const orderId = newGuid();
    const received = createHistoryEntry(cylinderId, 'Received', { orderId });
    const markedReady = createHistoryEntry(cylinderId, 'MarkedReady', { orderId });
    const undo = createHistoryEntry(cylinderId, 'ActionUndone', {
      details: `${UNDO_MARKER}${markedReady.id}||`,
      orderId,
    });
    const markedAgain = createHistoryEntry(cylinderId, 'MarkedReady', { orderId });

    const active = activeEvents([received, markedReady, undo, markedAgain]);

    expect(active).toHaveLength(2);
    expect(active).toContain(received);
    expect(active).toContain(markedAgain);
    expect(active).not.toContain(markedReady);
    expect(active).not.toContain(undo);
  });

  it('counts only one fill after undo and redo', () => {
    const cylinderId = newGuid();
    const first = createHistoryEntry(cylinderId, 'MarkedReady');
    const undo = createHistoryEntry(cylinderId, 'ActionUndone', { details: `${UNDO_MARKER}${first.id}||` });
    const second = createHistoryEntry(cylinderId, 'MarkedReady');

    const fills = activeEvents([first, undo, second]).filter((h) => h.eventType === 'MarkedReady').length;

    expect(fills).toBe(1);
  });
});
