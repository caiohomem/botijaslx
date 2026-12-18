import { randomUUID } from 'node:crypto';

/** Lowercase canonical UUID, matching how Npgsql and System.Text.Json render a Guid. */
export type Guid = string;

export function newGuid(): Guid {
  return randomUUID();
}

export function sameGuid(a: Guid | null | undefined, b: Guid | null | undefined): boolean {
  return a != null && b != null && a.toLowerCase() === b.toLowerCase();
}

/**
 * Order of .NET `Guid.CompareTo`. Its first three fields compare as unsigned integers and
 * the rest byte by byte, which for the canonical lowercase form is plain string order.
 */
export function compareGuids(a: Guid, b: Guid): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  return left < right ? -1 : left > right ? 1 : 0;
}
