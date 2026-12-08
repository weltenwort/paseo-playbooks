import { AsyncLocalStorage } from "node:async_hooks";
import { access as fsAccess, readdir as fsReaddir, readFile as fsReadFile, stat as fsStat } from "node:fs/promises";
import type { Stats } from "node:fs";

/**
 * The file system calls of the definition loaders (playbooks, ProjectPlaybooksManager, user config). Every call goes through one place so that
 *  - a load can run inside a read scope (`withReadScope`): the same path read twice costs one call, and `prefetch` can warm the
 *    calls it knows it will need with bounded concurrency (on NFS each call is a round trip, and a load used to make them one by one);
 *  - a test can put a latency on every call and count them (`fsHooks`), see docs/adrs/2026-12-02-display-cache.md.
 * Outside a scope every call goes straight to the disk.
 */
export const fsHooks: { onCall?: (op: string, file: string) => Promise<void> | void } = {};

const scope = new AsyncLocalStorage<Map<string, Promise<unknown>>>();

/** Most calls in flight at once when a load warms its files: enough to hide a round trip, few enough not to flood a network drive. */
export const FS_CONCURRENCY = 24;

async function call<T>(op: string, file: string, run: () => Promise<T>): Promise<T> {
  const memo = scope.getStore();
  const key = `${op}\0${file}`;
  const known = memo?.get(key);
  if (known) return known as Promise<T>;
  const started = (async () => {
    if (fsHooks.onCall) await fsHooks.onCall(op, file);
    return run();
  })();
  memo?.set(key, started);
  return started;
}

export function readFile(file: string, encoding: "utf8"): Promise<string> {
  return call("readFile", file, () => fsReadFile(file, encoding));
}

export function stat(file: string): Promise<Stats> {
  return call("stat", file, () => fsStat(file));
}

export async function readdir(dir: string): Promise<string[]> {
  // A copy: callers sort and filter what they get.
  return [...(await call("readdir", dir, () => fsReaddir(dir)))];
}

export function access(file: string, mode: number): Promise<void> {
  return call("access", file, () => fsAccess(file, mode));
}

/** Runs `fn` with a read scope: identical calls inside it (and inside what it awaits) are made once. The scope ends with `fn`. */
export function withReadScope<T>(fn: () => Promise<T>): Promise<T> {
  return scope.getStore() ? fn() : scope.run(new Map(), fn);
}

/** `fn` over `items`, at most `limit` at a time; results in input order. A failing item rejects the whole call, like Promise.all. */
export async function mapLimit<T, R>(items: readonly T[], fn: (item: T) => Promise<R>, limit = FS_CONCURRENCY): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Warms the scope with calls that will be made later; failures are not reported here (the later call sees the same error). */
export async function prefetch<T>(items: readonly T[], fn: (item: T) => Promise<unknown>): Promise<void> {
  await mapLimit(items, (item) => fn(item).then(() => undefined, () => undefined));
}
