/**
 * A UTC instant with microsecond precision, always `YYYY-MM-DDTHH:mm:ss.ffffffZ`.
 *
 * Postgres and .NET both keep microseconds and history is ordered by timestamp, so a
 * JS `Date` (milliseconds) would collapse events written in the same request and break
 * that ordering. The fixed width also makes plain string comparison chronological.
 */
export type Instant = string & { readonly __instant: unique symbol };

const INSTANT_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,7}))?(Z|[+-]\d{2}(?::?\d{2})?)?$/;

let lastIssuedMicros = 0n;

function format(epochMicros: bigint): Instant {
  const millis = Number(epochMicros / 1000n);
  const micros = Number(epochMicros % 1000n);
  const iso = new Date(millis).toISOString();
  return `${iso.slice(0, 23)}${String(micros).padStart(3, '0')}Z` as Instant;
}

function toEpochMicros(instant: Instant): bigint {
  const millis = BigInt(Date.parse(`${instant.slice(0, 23)}Z`));
  return millis * 1000n + BigInt(instant.slice(23, 26));
}

/** Strictly increasing within the process, so consecutive events never tie. */
export function now(): Instant {
  const current = BigInt(Date.now()) * 1000n;
  lastIssuedMicros = current > lastIssuedMicros ? current : lastIssuedMicros + 1n;
  return format(lastIssuedMicros);
}

/** Accepts ISO strings and Postgres `timestamptz` text (`2026-08-04 10:00:00.123456+00`). */
export function parseInstant(value: string): Instant {
  const match = INSTANT_PATTERN.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid instant: ${value}`);
  }
  const [, year, month, day, hour, minute, second, fraction = '', zone = 'Z'] = match;
  const normalizedZone =
    zone === 'Z' ? 'Z' : zone.length === 3 ? `${zone}:00` : zone.includes(':') ? zone : `${zone.slice(0, 3)}:${zone.slice(3)}`;
  const millis = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}${normalizedZone}`);
  if (Number.isNaN(millis)) {
    throw new Error(`Invalid instant: ${value}`);
  }
  // .NET ticks are 100ns; anything past microseconds is truncated, as Postgres does.
  const micros = BigInt(fraction.padEnd(6, '0').slice(0, 6));
  return format(BigInt(millis) * 1000n + micros);
}

export function instantFromDate(date: Date): Instant {
  return format(BigInt(date.getTime()) * 1000n);
}

/**
 * `System.Text.Json` DateTime: ISO-8601, at most 7 fractional digits, trailing zeros
 * removed, and no decimal point when the fraction is zero.
 */
export function jsonDate(instant: Instant): string {
  const fraction = instant.slice(20, 26).replace(/0+$/, '');
  const head = instant.slice(0, 19);
  return fraction ? `${head}.${fraction}Z` : `${head}Z`;
}

export function toDate(instant: Instant): Date {
  return new Date(Number(toEpochMicros(instant) / 1000n));
}

export function compareInstants(a: Instant, b: Instant): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function minInstant(values: Instant[]): Instant {
  return values.reduce((min, value) => (value < min ? value : min));
}

export function maxInstant(values: Instant[]): Instant {
  return values.reduce((max, value) => (value > max ? value : max));
}
