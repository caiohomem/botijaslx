/**
 * The TypeScript API stays off unless both variables are set. Production has neither
 * until cutover, so these routes cannot reach the production database before then.
 */
export function isInternalApiEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.INTERNAL_API_ENABLED === 'true' && Boolean(env.DATABASE_URL);
}

export function getServerApiKey(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const key = env.API_KEY?.trim();
  return key ? key : undefined;
}
