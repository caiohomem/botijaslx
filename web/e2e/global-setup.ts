import pg from 'pg';

async function globalSetup() {
  const databaseUrl = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('E2E_DATABASE_URL or DATABASE_URL is required');
  }

  const hostMatch = databaseUrl.match(/@([^/]+)\//);
  const host = hostMatch?.[1] ?? '';
  if (host.includes('ep-damp-rice') || host.includes('ep-dark-block')) {
    console.warn(
      '[e2e] Warning: connection host is not the botijaslx dev pooler. Use E2E_DATABASE_URL for branch dev (ep-patient-brook-…).',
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