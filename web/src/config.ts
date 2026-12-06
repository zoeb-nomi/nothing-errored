/** The one place for values that change between private and public. */

/** Replace `{{REPO_URL}}` with the public repository address when it exists. The repository is private tonight. */
export const REPO_URL = '{{REPO_URL}}';

export const repoIsPublic = (): boolean => !REPO_URL.includes('{{');

/** Where the game files live, relative to the page. */
export const GAME_DIR = 'game/';

export const MAX_SUBMISSIONS = 3;
export const MAX_HINTS = 3;
/** Rows shown in a results table. */
export const ROW_LIMIT = 200;
/** Rows counted before the page stops and says "more than". */
export const COUNT_CAP = 10000;
/** A query that runs longer than this is stopped. */
export const QUERY_TIMEOUT_MS = 8000;
export const STORAGE_KEY = 'nothing-errored:progress:v1';
export const CREDIT = 'Zoeb Nomi';
