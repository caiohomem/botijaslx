import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import * as relations from './relations';

const fullSchema = { ...schema, ...relations };

export type Db = NodePgDatabase<typeof fullSchema>;

const globalForDb = globalThis as unknown as { botijasPool?: Pool; botijasDb?: Db };

function sslFor(connectionString: string): false | { rejectUnauthorized: boolean } {
  const host = new URL(connectionString).hostname;
  return host === 'localhost' || host === '127.0.0.1' ? false : { rejectUnauthorized: true };
}

export function createDb(connectionString: string): { db: Db; pool: Pool } {
  // Interactive transactions (SELECT ... FOR UPDATE) need a real connection, so this
  // uses node-postgres against the Neon pooler rather than the HTTP driver.
  const pool = new Pool({
    connectionString,
    ssl: sslFor(connectionString),
    max: 5,
    idleTimeoutMillis: 10_000,
  });
  return { db: drizzle(pool, { schema: fullSchema }), pool };
}

export function getDb(): Db {
  if (globalForDb.botijasDb) {
    return globalForDb.botijasDb;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured');
  }

  const { db, pool } = createDb(connectionString);
  globalForDb.botijasPool = pool;
  globalForDb.botijasDb = db;
  return db;
}
