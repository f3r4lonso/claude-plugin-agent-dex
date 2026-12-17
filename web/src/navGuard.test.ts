import { afterEach, describe, expect, it, vi } from "vitest";
import { checkLeave, decideNavigation, getLastHash, handleHashChange, onHashChange, replaceCurrentHash, setLastHash, setLeaveGuard } from "./navGuard";

afterEach(() => setLeaveGuard(null));

describe("leave guard", () => {
  it("allows leaving without a guard", () => {
    expect(checkLeave()).toBe(true);
  });
  it("follows the guard answer", () => {
    setLeaveGuard(() => false);
    expect(checkLeave()).toBe(false);
    setLeaveGuard(() => true);
    expect(checkLeave()).toBe(true);
  });
  it("clears the guard with null", () => {
    setLeaveGuard(() => false);
    setLeaveGuard(null);
    expect(checkLeave()).toBe(true);
  });
  it("replaces a previous guard", () => {
    const a = vi.fn(() => false);
    const b = vi.fn(() => true);
    setLeaveGuard(a);
    setLeaveGuard(b);
    expect(checkLeave()).toBe(true);
    expect(a).not.toHaveBeenCalled();
  });
});

describe("decideNavigation", () => {
  it("accepts when the user may leave", () => {
    expect(decideNavigation({ lastHash: "#/estudio/a", nextHash: "#/dex", canLeave: true })).toEqual({
      action: "accept",
      hash: "#/dex",
    });
  });
  it("reverts to the last accepted hash otherwise", () => {
    expect(decideNavigation({ lastHash: "#/estudio/a", nextHash: "#/dex", canLeave: false })).toEqual({
      action: "revert",
      hash: "#/estudio/a",
    });
  });
});

function fakeEnv(start: string) {
  const env = {
    hash: start,
    replaced: [] as string[],
    getHash: () => env.hash,
    replaceHash: (h: string) => {
      env.replaced.push(h);
      env.hash = h;
    },
  };
  return env;
}

describe("handleHashChange (router scenario with a fake location)", () => {
  it("declined leave: restores the hash with replace, does not route, keeps lastHash", () => {
    const env = fakeEnv("#/estudio/a");
    setLeaveGuard(() => false);
    env.hash = "#/dex"; // the user clicked a nav link
    const r = handleHashChange(env, "#/estudio/a");
    expect(r).toEqual({ route: false, lastHash: "#/estudio/a" });
    expect(env.replaced).toEqual(["#/estudio/a"]);
    expect(env.hash).toBe("#/estudio/a");
  });
  it("accepted leave: routes and remembers the new hash", () => {
    const env = fakeEnv("#/estudio/a");
    setLeaveGuard(() => true);
    env.hash = "#/dex";
    expect(handleHashChange(env, "#/estudio/a")).toEqual({ route: true, lastHash: "#/dex" });
    expect(env.replaced).toEqual([]);
  });
  it("same hash never asks the guard", () => {
    const env = fakeEnv("#/estudio/a");
    const guard = vi.fn(() => false);
    setLeaveGuard(guard);
    expect(handleHashChange(env, "#/estudio/a")).toEqual({ route: true, lastHash: "#/estudio/a" });
    expect(guard).not.toHaveBeenCalled();
  });
  it("without guard always routes", () => {
    const env = fakeEnv("#/dex");
    env.hash = "#/sala";
    expect(handleHashChange(env, "#/dex")).toEqual({ route: true, lastHash: "#/sala" });
  });
});

describe("last accepted hash and replaceCurrentHash", () => {
  const fakeEnv = (start: string) => {
    const loc = { hash: start };
    return {
      loc,
      env: {
        getHash: () => loc.hash,
        replaceHash: vi.fn((h: string) => {
          loc.hash = h;
        }),
      },
    };
  };

  it("stores and returns the last accepted hash", () => {
    setLastHash("#/dex");
    expect(getLastHash()).toBe("#/dex");
  });

  it("replaces the current entry and moves the last accepted hash", () => {
    const { loc, env } = fakeEnv("#/estudio/a");
    setLastHash("#/estudio/a");
    replaceCurrentHash("#/estudio/b", env);
    expect(env.replaceHash).toHaveBeenCalledWith("#/estudio/b");
    expect(loc.hash).toBe("#/estudio/b");
    expect(getLastHash()).toBe("#/estudio/b");
  });

  it("a declined navigation after a rename restores the NEW hash, not the stale one", () => {
    const { loc, env } = fakeEnv("#/estudio/a");
    setLastHash("#/estudio/a");
    replaceCurrentHash("#/estudio/b", env);
    setLeaveGuard(() => false);
    loc.hash = "#/dex"; // the user clicks a link
    const r = onHashChange(env);
    expect(r.route).toBe(false);
    expect(loc.hash).toBe("#/estudio/b");
    expect(getLastHash()).toBe("#/estudio/b");
  });

  it("an accepted navigation updates the last accepted hash", () => {
    const { loc, env } = fakeEnv("#/estudio/a");
    setLastHash("#/estudio/a");
    loc.hash = "#/dex";
    expect(onHashChange(env).route).toBe(true);
    expect(getLastHash()).toBe("#/dex");
  });
});
