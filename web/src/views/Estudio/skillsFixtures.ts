// Test-only installed skills (shape of GET /api/studio/skills).
import type { InstalledSkill } from "./studioTypes";

const skill = (over: Partial<InstalledSkill> & { name: string }): InstalledSkill => ({
  description: "",
  scope: "user",
  plugin: null,
  installed: true,
  needs_attention: false,
  attention: [],
  files: ["SKILL.md"],
  ...over,
});

export const EVIL = "<img src=x onerror=alert(1)>";

export const installedSkills: InstalledSkill[] = [
  skill({ name: "code-review", description: "Reviews code before it ships.", scope: "user" }),
  skill({
    name: "deploy-helper",
    description: "Runs the release steps.",
    scope: "project",
    needs_attention: true,
    attention: ["scripts", "hooks"],
    files: ["SKILL.md", "scripts/deploy.sh"],
  }),
  skill({
    name: "pdf-tools",
    description: "Reads PDFs.",
    scope: "plugin",
    plugin: "office",
    needs_attention: true,
    attention: ["tools", "links", "incomplete"],
  }),
  skill({ name: "code-review", description: "Another review skill.", scope: "plugin", plugin: "other" }),
  skill({ name: "weird", description: EVIL, files: ["SKILL.md", EVIL] }),
];
