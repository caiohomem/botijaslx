#!/usr/bin/env node
/**
 * Wake the Neon dev branch before E2E (SELECT 1). Uses E2E_DATABASE_URL or DATABASE_URL.
 */
import pg from 'pg';

const url = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error('Set E2E_DATABASE_URL or DATABASE_URL to the Neon dev pooler URL.');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 45_000 });
try {
  await pool.query('select 1');
  console.log('Neon dev is reachable.');
} catch (error) {
  console.error('Failed to reach Neon:', error instanceof Error ? error.message : error);
  process.exit(1);
} finally {
  await pool.end();
}