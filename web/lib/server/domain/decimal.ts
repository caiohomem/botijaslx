/**
 * `Math.Round(value, decimals)` for .NET `decimal`, which rounds midpoints to even
 * (banker's rounding). Inputs come from `numeric` columns, so float noise is tolerated
 * when deciding whether a value sits exactly on a midpoint.
 */
export function roundHalfEven(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const scaled = value * factor;
  const floor = Math.floor(scaled);
  const diff = scaled - floor;
  const epsilon = 1e-9 * Math.max(1, Math.abs(scaled));

  let rounded: number;
  if (Math.abs(diff - 0.5) <= epsilon) {
    rounded = floor % 2 === 0 ? floor : floor + 1;
  } else {
    rounded = Math.round(scaled);
  }
  return rounded / factor;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
