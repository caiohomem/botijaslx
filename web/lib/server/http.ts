import { ZodError } from 'zod';
import { ValidationFailure } from './api/binding';
import { getServerApiKey, isInternalApiEnabled } from './config';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

/** `CreatedAtAction`: 201 with a Location header. */
export function created(body: unknown, location: string): Response {
  return Response.json(body, { status: 201, headers: { Location: location } });
}

/** `NoContent`. */
export function noContent(): Response {
  return new Response(null, { status: 204 });
}

type Handler<TContext> = (request: Request, context: TContext) => Promise<Response> | Response;

type RouteOptions = {
  /** Mirrors the .NET ApiKeyMiddleware, which lets /health through without a key. */
  public?: boolean;
};

/**
 * Wraps a route handler with the same contract as the .NET API: X-Api-Key check and
 * `{ error }` JSON bodies on failure.
 */
export function apiRoute<TContext = unknown>(
  handler: Handler<TContext>,
  options: RouteOptions = {},
): Handler<TContext> {
  return async (request, context) => {
    if (!isInternalApiEnabled()) {
      return json({ error: 'Internal API is disabled' }, 503);
    }

    if (!options.public) {
      const apiKey = getServerApiKey();
      if (!apiKey) {
        return json({ error: 'API key not configured' }, 503);
      }
      if (request.headers.get('x-api-key') !== apiKey) {
        return json({ error: 'Unauthorized' }, 401);
      }
    }

    try {
      return await handler(request, context);
    } catch (error) {
      if (error instanceof HttpError) {
        return json({ error: error.message }, error.status);
      }
      if (error instanceof ValidationFailure) {
        return error.toResponse();
      }
      if (error instanceof ZodError) {
        return json({ error: error.issues.map((issue) => issue.message).join('; ') }, 400);
      }
      const message = error instanceof Error ? error.message : 'Erro interno do servidor';
      console.error('[api]', request.method, new URL(request.url).pathname, error);
      return json({ error: message }, 500);
    }
  };
}
