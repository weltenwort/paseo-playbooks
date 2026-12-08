/**
 * A short-lived cache for what the screens SHOW (the panel's playbook list, the ProjectPlaybooksManager listing, the overview): a definition
 * load reads dozens of small files, and on a network drive each read is a round trip. See docs/adrs/2026-12-02-display-cache.md.
 *
 * Only display paths use it. Whatever decides what runs (a run start, validate_playbooks, restart, refresh_scripts, stage
 * admission) reads the files fresh and never goes through here.
 *
 * Staleness: a playbook file edited outside the plugin shows up within `DISPLAY_CACHE_TTL_MS`. The plugin's own writes (a profile
 * toggle, new ProjectPlaybooksManager files, a workspace created or archived, project_manager.json, refresh_scripts) call `invalidateDisplayCache()`.
 */
export const DISPLAY_CACHE_TTL_MS = 15_000;

const values = new Map<string, { at: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();
let generation = 0;

/** `load()` for `key`, reusing a result younger than the TTL and sharing one in-flight load between concurrent callers. Failures are not kept. */
export function displayCached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = values.get(key);
  if (hit && Date.now() - hit.at < DISPLAY_CACHE_TTL_MS) return Promise.resolve(hit.value as T);
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const started = generation;
  const promise = load().then((value) => {
    if (started === generation) values.set(key, { at: Date.now(), value });
    return value;
  }).finally(() => {
    if (inflight.get(key) === promise) inflight.delete(key);
  });
  inflight.set(key, promise);
  return promise;
}

/** Forgets everything: the next display read loads again. A load already running is not stored when it ends (it may have read the old files). */
export function invalidateDisplayCache(): void {
  generation++;
  values.clear();
  inflight.clear();
}

/** A cache key for a load of `kind` over `parts` (undefined parts are told apart from empty ones). */
export function displayKey(kind: string, ...parts: unknown[]): string {
  return `${kind}\0${parts.map((part) => JSON.stringify(part ?? null)).join("\0")}`;
}
