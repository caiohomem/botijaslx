export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string };

export function success(): Result<void>;
export function success<T>(value: T): Result<T>;
export function success<T>(value?: T): Result<T | undefined> {
  return { ok: true, value };
}

export function failure<T = never>(error: string): Result<T> {
  return { ok: false, error };
}
