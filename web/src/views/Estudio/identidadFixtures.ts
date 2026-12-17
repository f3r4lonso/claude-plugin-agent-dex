// Test-only catalog fixture mirroring api/src/agent_dex/data/studio_catalog.json (the fields U4 reads).
import type { Catalog } from "./studioTypes";

export const testCatalog: Catalog = {
  verified_on: "test",
  sources: [],
  tools: [],
  mcp_rule: {},
  models: {
    aliases: ["sonnet", "opus", "haiku", "fable", "inherit"],
    id_pattern: "^claude-[a-z0-9]+(-[a-z0-9]+)*(\\[1m\\])?$",
  },
  colors: ["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan"],
  permission_modes: [],
  name_rule: { pattern: "^[^:\\s-][^:\\s]{0,255}$", studio_recommended_pattern: "^[a-z0-9][a-z0-9-]{0,63}$" },
  fields: [],
};
