#!/usr/bin/env node
/**
 * Wake an archived Neon branch by touching it (SELECT 1 on pooler).
 *
 * Option A — explicit connection string:
 *   DATABASE_URL='postgresql://…-pooler…/neondb?sslmode=require' node scripts/wake-neon-dev.mjs
 *
 * Option B — Neon API (finds branch by name):
 *   NEON_API_KEY=… NEON_PROJECT_ID=sweet-butterfly-00812459 node scripts/wake-neon-dev.mjs
 *
 * Default branch name: vercel-dev (override with NEON_BRANCH_NAME).
 */
import pg from 'pg';

const branchName = process.env.NEON_BRANCH_NAME ?? 'vercel-dev';
const projectId = process.env.NEON_PROJECT_ID ?? 'sweet-butterfly-00812459';

async function wakeWithUrl(connectionString) {
  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 120_000,
  });
  try {
    const started = Date.now();
    await client.connect();
    await client.query('select 1 as ok');
    console.log(`OK: branch responded in ${Date.now() - started}ms (unarchive may still finish in the background).`);
  } finally {
    await client.end().catch(() => {});
  }
}

async function fetchPoolerUri(apiKey) {
  const headers = { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
  const branchesRes = await fetch(
    `https://console.neon.tech/api/v2/projects/${projectId}/branches`,
    { headers },
  );
  if (!branchesRes.ok) {
    throw new Error(`Neon branches list failed: ${branchesRes.status} ${await branchesRes.text()}`);
  }
  const branchesBody = await branchesRes.json();
  const branches = branchesBody.branches ?? [];
  const branch = branches.find((b) => b.name === branchName);
  if (!branch) {
    const names = branches.map((b) => b.name).join(', ');
    throw new Error(`Branch "${branchName}" not found. Existing: ${names || '(none)'}`);
  }

  console.log(`Found branch "${branchName}" id=${branch.id} current_state=${branch.current_state ?? 'unknown'}`);

  const role = process.env.NEON_ROLE ?? 'neondb_owner';
  const database = process.env.NEON_DATABASE ?? 'neondb';
  const password = process.env.NEON_PASSWORD;
  if (!password) {
    throw new Error(
      'Set NEON_PASSWORD (role password from Neon) alongside NEON_API_KEY, or pass DATABASE_URL instead.',
    );
  }

  const uriRes = await fetch(
    `https://console.neon.tech/api/v2/projects/${projectId}/connection_uri?branch_id=${branch.id}&database_name=${encodeURIComponent(database)}&role_name=${encodeURIComponent(role)}&pooled=true`,
    { headers },
  );
  if (!uriRes.ok) {
    throw new Error(`Neon connection_uri failed: ${uriRes.status} ${await uriRes.text()}`);
  }
  const { uri } = await uriRes.json();
  if (!uri || typeof uri !== 'string') {
    throw new Error('Neon connection_uri response missing uri');
  }
  const withPassword = uri.replace(
    /^(postgresql:\/\/)([^@]*)@/,
    (_, prefix, userPart) => {
      const user = userPart || encodeURIComponent(role);
      return `${prefix}${user}:${encodeURIComponent(password)}@`;
    },
  );
  return withPassword.includes('sslmode=') ? withPassword : `${withPassword}${withPassword.includes('?') ? '&' : '?'}sslmode=require`;
}

async function main() {
  const direct = process.env.DATABASE_URL ?? process.env.PREVIEW_DATABASE_URL;
  if (direct) {
    await wakeWithUrl(direct);
    return;
  }

  const apiKey = process.env.NEON_API_KEY;
  if (!apiKey) {
    console.error(
      'Missing DATABASE_URL / PREVIEW_DATABASE_URL or NEON_API_KEY.\n' +
        'Quick manual fix: Neon Console → branch vercel-dev → SQL Editor → SELECT 1;',
    );
    process.exit(1);
  }

  const uri = await fetchPoolerUri(apiKey);
  await wakeWithUrl(uri);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});