# Compatibilidad entre clientes

> Los formatos de Codex y Copilot cambian rápido. Antes de implementar cada exportador, verificar la documentación oficial vigente y anotar la fecha aquí.

## Mapa de conceptos (a verificar)

| Concepto | Claude Code | Codex CLI | GitHub Copilot |
|---|---|---|---|
| Instrucciones del proyecto | `CLAUDE.md` | `AGENTS.md` | `.github/copilot-instructions.md` / `AGENTS.md` |
| Agente / subagente | `agents/*.md` (frontmatter + prompt) | por verificar | `.github/agents/*.agent.md` (por verificar) |
| Skill | `skills/<n>/SKILL.md` | por verificar | por verificar |
| Distribución | Plugin + marketplace | por verificar | por verificar |

## Estrategia

- **Canónico = formato Claude** (ver `architecture.md`).
- Un **exportador por destino** convierte y genera un **informe de pérdidas**: qué campos no tienen equivalente (p. ej. herramientas, hooks, modelo).
- Lo que no se puede traducir se documenta en el archivo exportado como comentario, no se inventa.

## Destinos y entregables

| Destino | Entregable | Fase |
|---|---|---|
| Claude Code (plugin) | Carpeta con `.claude-plugin/plugin.json` | 4 |
| Claude Code (CLI) | Archivos en `~/.claude/agents` y `~/.claude/skills` | 2 |
| Codex | `AGENTS.md` + skills equivalentes | 5 |
| Copilot | Archivo de agente + instrucciones | 5 |

## Importación

`.agentdex` (zip de la carpeta canónica) o URL de repo GitHub. Se aplica el mismo flujo de revisión y confirmación de la captura.

## Verificación de Claude Code: agentes y skills (2026-10-29)

Tarea 0 del Estudio. Catálogo resultante: `api/src/agent_dex/data/studio_catalog.json`.

**Fuentes oficiales consultadas (2026-10-29):** `code.claude.com/docs/en/` páginas `sub-agents`, `skills`, `tools-reference`, `permission-modes`, `model-config` y `settings`. Se comparó además la lista de campos (solo nombres) de los agentes reales del usuario: `name`, `description`, `tools`, `model`, `color`, `skills`, `disallowedTools`; todos coinciden con la documentación.

**Verificado:** campos de agente `name`, `description`, `tools`, `disallowedTools`, `model`, `permissionMode`, `skills`, `mcpServers`, `hooks`, `color`, `maxTurns`, `memory`, `background`, `effort`, `isolation` y otros; herramientas (Read, Grep, Glob, Edit, Write, NotebookEdit, Bash, PowerShell, WebFetch, WebSearch, Agent, TodoWrite); modos de permiso `default`, `acceptEdits`, `plan`, `auto`, `dontAsk`, `bypassPermissions`; colores (red, blue, green, yellow, purple, orange, pink, cyan); alias de modelo (sonnet, opus, haiku, fable, inherit) e ids `claude-…`; precedencia de agentes (organización, `--agents`, proyecto, usuario, plugin) y de skills (empresa, personal, proyecto).

**Queda como `observed_only`:** ningún campo. Los textos de riesgo y el nivel de poder de cada herramienta (`grants`) son criterio del Estudio, no de la documentación.

**Campos (V) de `estudio-diseno.md` resueltos:**
- Nombre: la documentación solo exige hasta 256 caracteres, sin `:` y sin empezar por `-`. No exige minúsculas; el Estudio mantiene "minúsculas, números y guiones" como recomendación propia (el catálogo guarda ambos patrones).
- Modelo: confirmado (alias e id completo `claude-…`, más `inherit`).
- Color: confirmada la lista de ocho colores.
- `disallowedTools`: confirmado; puede mostrarse siempre.
- `permissionMode`: confirmado, con seis modos (más `manual` como alias de `default`). Se ignora en agentes que vienen de un plugin, igual que `hooks` y `mcpServers`.
- `skills`: confirmado como lista de nombres.

**Notas:** `Task` pasó a llamarse `Agent` (el catálogo conserva ambos). `TodoWrite` está desactivado por defecto en favor de `TaskCreate` y similares, pero sigue siendo un nombre válido. Los campos desconocidos se ignoran sin error en Claude Code, así que el Estudio debe avisar de campos no reconocidos.

## Personalidad (añadido el 2026-11-02)

La personalidad opcional de un agente se guarda como bloque Markdown gestionado dentro del cuerpo del archivo (`agent-dex:personality`). Al exportar a Codex o Copilot viaja como texto de instrucciones y el informe de pérdidas la marca «se conserva como texto». Los estilos de apariencia no se exportan a otros clientes; solo el paquete `.agentdex` puede incluirlos. Ver `personalidad-y-estilos-diseno.md`.
