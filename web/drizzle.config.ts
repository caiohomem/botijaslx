import { defineConfig } from 'drizzle-kit';

// Only `drizzle-kit pull` is used while the .NET API owns the schema. Never run
// `push` or `migrate` against production: EF Core migrations are still the source of truth.
export default defineConfig({
  dialect: 'postgresql',
  schema: './lib/server/db/schema.ts',
  out: './lib/server/db',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://devuser:devpass@localhost:5432/devdb',
  },
  tablesFilter: ['!__EFMigrationsHistory'],
});
