/** The one place for values that change between private and public. */

/** Replace `{{REPO_URL}}` with the public repository address when it exists. Set at release; the normal build works without it. */
export const REPO_URL = 'https://github.com/zoeb-nomi/nothing-errored';

export const repoIsPublic = (): boolean => !REPO_URL.includes('{{');

/** The public address of the site, for the card and the share tags. Replace before a release build. */
export const SITE_URL = 'https://nothing-errored.zoebnomi.com';

export const siteIsSet = (): boolean => !SITE_URL.includes('{{');

/** A file in the repository, or null while the repository link is a placeholder. Assumes the default branch is main. */
export const repoFileUrl = (file: string): string | null =>
  repoIsPublic() ? `${REPO_URL.replace(/\/$/, '')}/blob/main/${file}` : null;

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

/** Attribution for the data (CC BY 4.0). The dataset address is the one the source project's README gives. */
export const DATASET_URL = 'https://github.com/zoeb-nomi/agent-eval-bench';
export const LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';
