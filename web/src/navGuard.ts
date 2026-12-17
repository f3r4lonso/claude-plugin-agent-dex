// Leave guard shared by the router and the screens (no React). A screen with unsaved work registers a
// guard; the router asks it before accepting a hash change.
let guard: (() => boolean) | null = null;

/** The guard returns true when it is fine to leave. Pass null to clear it. */
export function setLeaveGuard(fn: (() => boolean) | null): void {
  guard = fn;
}

export function checkLeave(): boolean {
  return guard ? guard() : true;
}

export function decideNavigation(a: {
  lastHash: string;
  nextHash: string;
  canLeave: boolean;
}): { action: "accept" | "revert"; hash: string } {
  return a.canLeave ? { action: "accept", hash: a.nextHash } : { action: "revert", hash: a.lastHash };
}

export interface HashEnv {
  getHash(): string;
  /** Replaces the current history entry's hash; must not fire hashchange nor add an entry. */
  replaceHash(hash: string): void;
}

/** Router decision for one hashchange. `route: false` means: do not switch views. */
export function handleHashChange(env: HashEnv, lastHash: string): { route: boolean; lastHash: string } {
  const next = env.getHash();
  if (next === lastHash) return { route: true, lastHash };
  const d = decideNavigation({ lastHash, nextHash: next, canLeave: checkLeave() });
  if (d.action === "revert") {
    env.replaceHash(d.hash);
    return { route: false, lastHash: d.hash };
  }
  return { route: true, lastHash: d.hash };
}

// The router's last accepted hash lives here so that a programmatic replacement (e.g. a rename of the
// agent being edited) and a later declined navigation agree on which hash to restore.
let lastAccepted = "";

export function setLastHash(hash: string): void {
  lastAccepted = hash;
}

export function getLastHash(): string {
  return lastAccepted;
}

/** Router entry point: decides one hashchange against the module's last accepted hash and records the result. */
export function onHashChange(env: HashEnv): { route: boolean } {
  const r = handleHashChange(env, lastAccepted);
  lastAccepted = r.lastHash;
  return { route: r.route };
}

/**
 * Replaces the current history entry's hash without a hashchange (so the router does not switch views)
 * and records it as the last accepted hash.
 */
export function replaceCurrentHash(hash: string, env: Pick<HashEnv, "replaceHash">): void {
  env.replaceHash(hash);
  lastAccepted = hash;
}
