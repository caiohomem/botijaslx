import pg from 'pg';

async function globalSetup() {
  const databaseUrl = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('E2E_DATABASE_URL or DATABASE_URL is required');
  }

  const hostMatch = databaseUrl.match(/@([^/]+)\//);
  const host = hostMatch?.[1] ?? '';
  if (host.includes('ep-damp-rice')) {
    console.warn(
      '[e2e] Warning: connection host looks like production Neon. Use the dev pooler from E2E_DATABASE_URL.',
    );
  }

  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 30_000 });
  try {
    await pool.query('select 1');
  } finally {
    await pool.end();
  }
}

export default globalSetup;