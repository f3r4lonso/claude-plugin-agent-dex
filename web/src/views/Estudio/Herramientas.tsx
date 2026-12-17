// Herramientas y permisos tab: which tools the agent may use. Presentational: the container wires it to the store.
import { useState } from "react";
import {
  addCustomTool,
  chooseMode,
  entryNoteId,
  grantLabel,
  normalizeForSave,
  powerNotes,
  removeTool,
  toggleTool,
  toolRows,
  type Mode,
} from "./herramientasModel";
import { MSG, didYouMean } from "./mensajes";
import type { Catalog } from "./studioTypes";

export interface HerramientasProps {
  /** Draft list; null = no list, so the agent inherits ALL tools. */
  tools: string[] | null;
  originalTools: string[] | null;
  catalog: Catalog | null;
  readOnly: boolean;
  /** Frontmatter keys other than the editable ones; the API does not return their values. */
  extraKeys: string[];
  onChange: (tools: string[] | null) => void;
}

const LIST_STYLE = { listStyle: "none", margin: 0, padding: 0 } as const;
const ROW_STYLE = { display: "flex", flexWrap: "wrap", gap: ".5rem", alignItems: "baseline", padding: ".35rem 0" } as const;

function RaisedTag({ id }: { id: string }) {
  return (
    <span id={id} className="badge">
      {MSG.toolsRaisesPower}
    </span>
  );
}

export function Herramientas({ tools, originalTools, catalog, readOnly, extraKeys, onChange }: HerramientasProps) {
  const [custom, setCustom] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);

  // The store always holds what the screen shows; an empty list ("Solo" with nothing marked) blocks saving.
  const mode: Mode = tools === null ? "all" : "list";
  const all = mode === "all";
  const shown = tools ?? [];
  const { catalogRows, extraRows } = toolRows(catalog, shown);
  const notes = tools !== null && tools.length === 0 ? [] : powerNotes(originalTools, tools, catalog);
  const noteIds = new Set(notes.map((n) => n.id));
  const noteTexts = [...new Set(notes.map((n) => n.text))];

  const apply = (next: string[]) => onChange(normalizeForSave(next));
  const pickMode = (m: Mode) => {
    setCustomError(null);
    const next = chooseMode(m, tools, originalTools);
    if (next !== tools) onChange(next);
  };
  const add = () => {
    const r = addCustomTool(shown, custom);
    setCustomError(r.error);
    if (r.error) return;
    setCustom("");
    if (r.tools !== shown) apply(r.tools);
  };

  const listDisabled = readOnly || all;
  const showEmpty = mode === "list" && shown.length === 0;

  return (
    <div className="estudio-herramientas">
      {readOnly && (
        <p className="panel" role="note">
          {MSG.toolsReadOnly}
        </p>
      )}
      {catalog === null && (
        <p className="small muted" role="status">
          {MSG.toolsCatalogError}
        </p>
      )}

      <fieldset className="block">
        <legend>
          <strong>{MSG.toolsModeLegend}</strong>
        </legend>
        <div>
          <input
            id="herramientas-mode-list"
            type="radio"
            name="herramientas-mode"
            checked={mode === "list"}
            disabled={readOnly}
            onChange={() => pickMode("list")}
          />{" "}
          <label htmlFor="herramientas-mode-list">{MSG.toolsModeList}</label>
        </div>
        <div>
          <input
            id="herramientas-mode-all"
            type="radio"
            name="herramientas-mode"
            checked={mode === "all"}
            disabled={readOnly}
            onChange={() => pickMode("all")}
          />{" "}
          <label htmlFor="herramientas-mode-all">{MSG.toolsModeAll}</label>
        </div>
      </fieldset>

      <div id="herramientas-notes" role="status" aria-label={MSG.toolsNotesLabel} className="block">
        {noteTexts.length > 0 && (
          <ul>
            {noteTexts.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </div>

      {showEmpty && (
        <p id="herramientas-empty" role="status" className="small field-error">
          {MSG.toolsEmptyList} {MSG.toolsEmptyInline}
        </p>
      )}
      {all && (
        <p id="herramientas-all-hint" className="small muted">
          {MSG.toolsAllHint}
        </p>
      )}

      <fieldset className="block">
        <legend>
          <strong>{MSG.toolsListLegend}</strong>
        </legend>
        <ul style={LIST_STYLE}>
          {catalogRows.map((r, i) => {
            const id = `herramientas-tool-${i}`;
            const raised = noteIds.has(entryNoteId(r.name, catalog)) && r.checked;
            const described = [`${id}-risk`, `${id}-badge`, raised ? `${id}-raised` : ""].filter(Boolean).join(" ");
            return (
              <li key={r.name} style={ROW_STYLE}>
                <input
                  id={id}
                  type="checkbox"
                  data-tool={r.name}
                  checked={r.checked}
                  disabled={listDisabled}
                  aria-describedby={described}
                  onChange={() => apply(toggleTool(shown, r.name))}
                />
                <label htmlFor={id}>
                  <strong>{r.name}</strong>
                </label>
                <span id={`${id}-badge`} className="badge">
                  {grantLabel(r.grant)}
                </span>
                {raised && <RaisedTag id={`${id}-raised`} />}
                <span id={`${id}-risk`} className="small muted">
                  {r.risk}
                </span>
              </li>
            );
          })}
          {extraRows.map((r, i) => {
            const id = `herramientas-extra-${i}`;
            const raised = noteIds.has(entryNoteId(r.name, catalog));
            const parts = [
              catalog ? `${id}-outside` : "",
              r.suggestion ? `${id}-hint` : "",
              raised ? `${id}-raised` : "",
            ].filter(Boolean);
            return (
              <li key={`${r.name}-${i}`} style={ROW_STYLE}>
                <strong id={`${id}-name`}>{r.name}</strong>
                {catalog && (
                  <span id={`${id}-outside`} className="badge">
                    {MSG.toolsOutsideCatalog}
                  </span>
                )}
                {raised && <RaisedTag id={`${id}-raised`} />}
                {r.suggestion && (
                  <span id={`${id}-hint`} className="small muted">
                    {didYouMean(r.suggestion)}
                  </span>
                )}
                <button
                  type="button"
                  className="chip"
                  disabled={readOnly}
                  aria-label={`${MSG.toolsRemove} ${r.name}`}
                  aria-describedby={[...parts, `${id}-name`].join(" ")}
                  onClick={() => apply(removeTool(shown, r.name))}
                >
                  {MSG.toolsRemove}
                </button>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <div className="field block">
        <label htmlFor="herramientas-add">
          <strong>{MSG.toolsAddLabel}</strong>
        </label>
        <div style={{ display: "flex", gap: ".5rem" }}>
          <input
            id="herramientas-add"
            type="text"
            value={custom}
            maxLength={100}
            disabled={listDisabled}
            aria-invalid={customError ? true : undefined}
            aria-describedby={customError ? "herramientas-add-help herramientas-add-error" : "herramientas-add-help"}
            onChange={(e) => {
              setCustom(e.target.value);
              setCustomError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <button type="button" className="chip" disabled={listDisabled} onClick={add}>
            {MSG.toolsAddButton}
          </button>
        </div>
        <p id="herramientas-add-help" className="small muted">
          {MSG.toolsAddHelp}
        </p>
        {customError && (
          <p id="herramientas-add-error" role="alert" className="small field-error">
            {customError}
          </p>
        )}
      </div>

      {extraKeys.length > 0 && (
        <section className="block" aria-labelledby="herramientas-extra-title">
          <h3 id="herramientas-extra-title">{MSG.toolsExtraTitle}</h3>
          <ul>
            {extraKeys.map((k) => (
              <li key={k}>
                <code>{k}</code>
              </li>
            ))}
          </ul>
          <p className="small muted">{MSG.toolsExtraText}</p>
        </section>
      )}
    </div>
  );
}
