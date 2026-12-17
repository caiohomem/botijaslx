import type { CylinderEventType, CylinderHistoryEntry } from '../cylinderHistoryEntry';

/**
 * Finds history events cancelled by an ActionUndone entry. The undone id is stored in
 * Details as `||UNDO:{guid}||`.
 */
export const UNDO_MARKER = '||UNDO:';

const DASHED = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** The `Guid.TryParse` formats used in practice: D, N, B and P. */
const GUID_PATTERN = new RegExp(`^(?:${DASHED}|[0-9a-f]{32}|\\{${DASHED}\\}|\\(${DASHED}\\))$`, 'i');

function normalizeGuid(value: string): string | null {
  const trimmed = value.trim();
  if (!GUID_PATTERN.test(trimmed)) {
    return null;
  }
  const hex = trimmed.replace(/[^0-9a-f]/gi, '').toLowerCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function extractUndoneIds(
  entries: Iterable<Pick<CylinderHistoryEntry, 'eventType' | 'details'>>,
): Set<string> {
  const undoneIds = new Set<string>();

  for (const entry of entries) {
    if (entry.eventType !== ('ActionUndone' satisfies CylinderEventType)) {
      continue;
    }

    const details = entry.details ?? '';
    let start = details.indexOf(UNDO_MARKER);
    if (start < 0) {
      continue;
    }

    start += UNDO_MARKER.length;
    const end = details.indexOf('||', start);
    if (end < 0) {
      continue;
    }

    const id = normalizeGuid(details.slice(start, end));
    if (id) {
      undoneIds.add(id);
    }
  }

  return undoneIds;
}

/** Business events that still count: excludes ActionUndone entries and what they undid. */
export function activeEvents(history: Iterable<CylinderHistoryEntry>): CylinderHistoryEntry[] {
  const list = Array.from(history);
  const undoneIds = extractUndoneIds(list);

  return list.filter((entry) => entry.eventType !== 'ActionUndone' && !undoneIds.has(entry.id.toLowerCase()));
}
