import { getDb } from '../db';
import { createRepositories, type Repositories } from '../infrastructure/repositories';
import { DbSession } from '../infrastructure/session';

/** One session per request, like the scoped EF DbContext. */
export function requestRepos(): Repositories {
  return createRepositories(new DbSession(getDb()));
}
