import { describe, expect, it } from "vitest";
import { applyAgentEvent, initialLive } from "./live";

describe("applyAgentEvent", () => {
  it("records agent.changed, bumps seq and dexVersion", () => {
    const s0 = initialLive();
    const s1 = applyAgentEvent(s0, { topic: "agent.changed", id: "user:a", hash: "h1", source: "studio", version_id: "v1" });
    expect(s1.agentEvents.seq).toBe(1);
    expect(s1.agentEvents.last).toEqual({ topic: "agent.changed", id: "user:a", hash: "h1", source: "studio", versionId: "v1" });
    expect(s1.dexVersion).toBe(s0.dexVersion + 1);
    expect(s0.agentEvents.seq).toBe(0);
  });
  it("records agent.external_change with current_hash and does not bump dexVersion", () => {
    const s1 = applyAgentEvent(initialLive(), { topic: "agent.external_change", id: "user:a", current_hash: "h9" });
    expect(s1.agentEvents.last).toEqual({ topic: "agent.external_change", id: "user:a", currentHash: "h9" });
    expect(s1.agentEvents.seq).toBe(1);
    expect(s1.dexVersion).toBe(0);
  });
  it("records agent.conflict", () => {
    const s1 = applyAgentEvent(initialLive(), { topic: "agent.conflict", id: "user:a" });
    expect(s1.agentEvents.last).toEqual({ topic: "agent.conflict", id: "user:a" });
  });
  it("increments seq for each event", () => {
    let s = initialLive();
    s = applyAgentEvent(s, { topic: "agent.conflict", id: "a" });
    s = applyAgentEvent(s, { topic: "agent.conflict", id: "a" });
    expect(s.agentEvents.seq).toBe(2);
  });
  it("ignores unknown topics and malformed messages (same object)", () => {
    const s = initialLive();
    expect(applyAgentEvent(s, { topic: "status", id: "a" })).toBe(s);
    expect(applyAgentEvent(s, { topic: "agent.changed" })).toBe(s);
    expect(applyAgentEvent(s, { topic: "agent.changed", id: 5 as unknown as string })).toBe(s);
    expect(applyAgentEvent(s, { topic: "agent.changed", id: "" })).toBe(s);
    expect(applyAgentEvent(s, null as never)).toBe(s);
    expect(applyAgentEvent(s, { topic: "agent.external_change", id: "a" })).toBe(s);
  });
  it("drops non-string optional fields", () => {
    const s = applyAgentEvent(initialLive(), { topic: "agent.changed", id: "a", hash: 3 as unknown as string });
    expect(s.agentEvents.last).toEqual({ topic: "agent.changed", id: "a" });
  });
});
