/** Mirrors .NET `InvalidOperationException`: a rule forbids this transition. */
export class InvalidOperationError extends Error {
  override name = 'InvalidOperationError';
}

/** Mirrors .NET `ArgumentException`, including the ` (Parameter 'x')` message suffix. */
export class ArgumentError extends Error {
  override name = 'ArgumentError';

  constructor(
    message: string,
    public readonly paramName?: string,
  ) {
    super(paramName ? `${message} (Parameter '${paramName}')` : message);
  }
}

/** `string.IsNullOrWhiteSpace`. */
export function isNullOrWhiteSpace(value: string | null | undefined): boolean {
  return value == null || value.trim() === '';
}

/** Keeps only decimal digits, like `char.IsDigit` (Unicode category Nd). */
export function digitsOnly(value: string): string {
  return Array.from(value)
    .filter((char) => /\p{Nd}/u.test(char))
    .join('');
}
