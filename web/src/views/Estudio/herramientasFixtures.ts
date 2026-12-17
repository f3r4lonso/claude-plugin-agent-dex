// Test-only catalog with the tools of api/src/agent_dex/data/studio_catalog.json (names, risk, grants, readonly).
import { testCatalog } from "./identidadFixtures";
import type { Catalog } from "./studioTypes";

export const toolsCatalog: Catalog = {
  ...testCatalog,
  tools: [
    { name: "Read", risk: "Lee archivos. No cambia nada.", grants: "files", readonly: true },
    { name: "Grep", risk: "Busca texto dentro de archivos. No cambia nada.", grants: "files", readonly: true },
    { name: "Glob", risk: "Busca archivos por nombre. No cambia nada.", grants: "files", readonly: true },
    { name: "Edit", risk: "Modifica archivos existentes.", grants: "files", readonly: false },
    { name: "Write", risk: "Crea o reemplaza archivos completos.", grants: "files", readonly: false },
    { name: "NotebookEdit", risk: "Modifica celdas de cuadernos Jupyter.", grants: "files", readonly: false },
    { name: "Bash", risk: "Ejecuta comandos en tu equipo: puede hacer casi cualquier cosa.", grants: "commands", readonly: false },
    { name: "WebFetch", risk: "Descarga el contenido de una página web.", grants: "network", readonly: true },
    { name: "WebSearch", risk: "Busca en internet.", grants: "network", readonly: true },
    { name: "Agent", risk: "Lanza otros agentes que trabajan por su cuenta (antes se llamaba Task).", grants: "none", readonly: false },
    { name: "Skill", risk: "Ejecuta una skill dentro de la conversación.", grants: "none", readonly: false },
  ],
  mcp_rule: { pattern: "mcp__*", grants: "external", readonly: false },
};
