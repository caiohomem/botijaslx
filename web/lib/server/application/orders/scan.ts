import type { Cylinder } from '../../domain/cylinder';
import type { CylinderRepository } from '../../domain/repositories';
import { LabelToken } from '../../domain/valueObjects';

/** `TrimStart('#', '0')` then `long.TryParse`, the way a scanned code is read. */
export function tryParseSequential(token: string): number | null {
  const cleaned = token.replace(/^[#0]+/, '').trim();
  if (!/^[+-]?\d+$/.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned);
  return Number.isSafeInteger(value) ? value : null;
}

/** Sequential number first (`1`, `0001`, `#0001`), then the label token. */
export async function findCylinderByScan(token: string, cylinders: CylinderRepository): Promise<Cylinder | null> {
  const sequential = tryParseSequential(token);
  if (sequential != null && sequential > 0) {
    const byNumber = await cylinders.findBySequentialNumber(sequential);
    if (byNumber) {
      return byNumber;
    }
  }
  return cylinders.findByLabelToken(LabelToken.create(token));
}
