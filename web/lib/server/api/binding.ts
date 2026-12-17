import { randomBytes } from 'node:crypto';

/*
 * ASP.NET Core model binding with `[ApiController]`, `<Nullable>enable</Nullable>` and the
 * System.Text.Json web defaults: property names match case-insensitively, a missing
 * non-nullable string is "required", missing value types take their default, and any
 * failure becomes a 400 ValidationProblemDetails before the action runs.
 */

export type FieldSpec =
  | 'string'
  | 'string?'
  | 'bool'
  | 'int'
  | 'int?'
  | 'decimal'
  | 'guid'
  | 'guid?'
  | 'guid[]?'
  | 'string[]?';

type FieldValue<T extends FieldSpec> = T extends 'string'
  ? string
  : T extends 'string?'
    ? string | null
    : T extends 'bool'
      ? boolean
      : T extends 'int' | 'decimal'
        ? number
        : T extends 'int?'
          ? number | null
          : T extends 'guid'
            ? string
            : T extends 'guid?'
              ? string | null
              : T extends 'guid[]?'
                ? string[] | null
                : string[] | null;

export type Bound<T extends Record<string, FieldSpec>> = { [K in keyof T]: FieldValue<T[K]> };

const GUID_D = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GUID_ANY = /^(?:[0-9a-f]{32}|\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?|\([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\))$/i;

function traceId(): string {
  return `00-${randomBytes(16).toString('hex')}-${randomBytes(8).toString('hex')}-00`;
}

export function problem(status: number, title: string, extra: Record<string, unknown> = {}): Response {
  const type =
    status === 400
      ? 'https://tools.ietf.org/html/rfc9110#section-15.5.1'
      : status === 404
        ? 'https://tools.ietf.org/html/rfc9110#section-15.5.5'
        : undefined;
  return new Response(JSON.stringify({ ...(type ? { type } : {}), title, status, ...extra, traceId: traceId() }), {
    status,
    headers: { 'content-type': 'application/problem+json; charset=utf-8' },
  });
}

export class ValidationFailure extends Error {
  constructor(readonly errors: Record<string, string[]>) {
    super('One or more validation errors occurred.');
  }

  toResponse(): Response {
    return problem(400, this.message, { errors: this.errors });
  }
}

/** .NET `Guid.Parse` formats; the result is the lowercase canonical form. */
export function parseGuid(value: string): string | null {
  const trimmed = value.trim();
  if (!GUID_ANY.test(trimmed)) {
    return null;
  }
  const hex = trimmed.replace(/[^0-9a-f]/gi, '').toLowerCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function routeGuid(name: string, value: string): string {
  const id = parseGuid(decodeURIComponent(value));
  if (id == null) {
    throw new ValidationFailure({ [name]: [`The value '${decodeURIComponent(value)}' is not valid.`] });
  }
  return id;
}

export function routeLong(name: string, value: string): number {
  const decoded = decodeURIComponent(value);
  if (!/^-?\d+$/.test(decoded.trim()) || !Number.isSafeInteger(Number(decoded))) {
    throw new ValidationFailure({ [name]: [`The value '${decoded}' is not valid.`] });
  }
  return Number(decoded);
}

function bindField(spec: FieldSpec, raw: unknown, path: string, errors: Record<string, string[]>, label: string) {
  const fail = (message: string) => {
    errors[path] = [message];
    return undefined;
  };
  const invalid = () =>
    fail(`The JSON value could not be converted to ${dotnetType(spec)}. Path: ${path} | LineNumber: 0 | BytePositionInLine: 0.`);

  if (raw === undefined || raw === null) {
    if (spec === 'string' || spec === 'guid') {
      return raw === undefined || spec === 'string' ? fail(`The ${label} field is required.`) : invalid();
    }
    if (spec === 'bool') return raw === null ? invalid() : false;
    if (spec === 'int' || spec === 'decimal') return raw === null ? invalid() : 0;
    return null;
  }

  switch (spec) {
    case 'string':
    case 'string?':
      return typeof raw === 'string' ? raw : invalid();
    case 'bool':
      return typeof raw === 'boolean' ? raw : invalid();
    case 'int':
    case 'int?':
    case 'decimal': {
      const value = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
      if (typeof value !== 'number' || !Number.isFinite(value)) return invalid();
      if (spec !== 'decimal' && (!Number.isInteger(value) || Math.abs(value) > 2_147_483_647)) return invalid();
      return value;
    }
    case 'guid':
    case 'guid?': {
      const id = typeof raw === 'string' && GUID_D.test(raw) ? raw.toLowerCase() : null;
      return id ?? invalid();
    }
    case 'guid[]?':
    case 'string[]?': {
      if (!Array.isArray(raw)) return invalid();
      const out: string[] = [];
      for (const [index, item] of raw.entries()) {
        if (spec === 'guid[]?') {
          if (typeof item !== 'string' || !GUID_D.test(item)) {
            errors[`${path}[${index}]`] = [
              `The JSON value could not be converted to System.Guid. Path: ${path}[${index}] | LineNumber: 0 | BytePositionInLine: 0.`,
            ];
            return undefined;
          }
          out.push(item.toLowerCase());
        } else {
          if (item !== null && typeof item !== 'string') return invalid();
          out.push(item);
        }
      }
      return out;
    }
  }
}

function dotnetType(spec: FieldSpec): string {
  switch (spec) {
    case 'bool':
      return 'System.Boolean';
    case 'int':
    case 'int?':
      return 'System.Int32';
    case 'decimal':
      return 'System.Decimal';
    case 'guid':
    case 'guid?':
      return 'System.Guid';
    default:
      return 'System.String';
  }
}

/**
 * Binds a `[FromBody]` record. `parameterName` is the C# action parameter: when the body
 * itself cannot be read, ASP.NET also reports that parameter as required.
 */
export async function bindBody<T extends Record<string, FieldSpec>>(
  request: Request,
  fields: T,
  parameterName?: string,
): Promise<Bound<T>> {
  const text = await request.text();
  if (text.trim() === '') {
    throw new ValidationFailure({
      '': ['A non-empty request body is required.'],
      ...(parameterName ? { [parameterName]: [`The ${parameterName} field is required.`] } : {}),
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ValidationFailure({
      $: ['The JSON value could not be parsed.'],
      ...(parameterName ? { [parameterName]: [`The ${parameterName} field is required.`] } : {}),
    });
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ValidationFailure({ $: ['The JSON value could not be converted to the request type.'] });
  }

  const byLowerName = new Map<string, unknown>();
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    byLowerName.set(key.toLowerCase(), value);
  }

  const errors: Record<string, string[]> = {};
  const result: Record<string, unknown> = {};
  for (const [name, spec] of Object.entries(fields)) {
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    const raw = byLowerName.get(name.toLowerCase());
    result[name] = bindField(spec, raw, raw === undefined ? label : `$.${name}`, errors, label);
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationFailure(errors);
  }
  return result as Bound<T>;
}

/** `[FromQuery] string` (non-nullable): missing, empty or whitespace never reaches the action. */
export function requireQuery(request: Request, name: string): string {
  const value = queryString(request, name);
  if (value == null || value.trim() === '') {
    throw new ValidationFailure({ [name]: [`The ${name} field is required.`] });
  }
  return value;
}

/** `[FromQuery] int` with a C# default. A non-integer is a validation error; a missing value uses the default. */
export function queryInt(request: Request, name: string, fallback: number): number {
  const raw = queryString(request, name);
  if (raw == null || raw.trim() === '') {
    return fallback;
  }
  if (!/^-?\d+$/.test(raw.trim()) || !Number.isSafeInteger(Number(raw)) || Math.abs(Number(raw)) > 2_147_483_647) {
    throw new ValidationFailure({ [name]: [`The value '${raw}' is not valid.`] });
  }
  return Number(raw);
}

/** `[FromQuery] string?`: the first value, or null. */
export function queryString(request: Request, name: string): string | null {
  const params = new URL(request.url).searchParams;
  for (const [key, value] of params) {
    if (key.toLowerCase() === name.toLowerCase()) {
      return value;
    }
  }
  return null;
}
