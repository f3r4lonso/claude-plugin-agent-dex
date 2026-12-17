// Skills tab: the skills the agent uses, and a search over the installed skills to add more.
// Presentational: the container loads the lists (with a stale-response guard) and wires onChange to the store.
import { useEffect, useId, useRef, useState } from "react";
import {
  MSG,
  skillsAddAria,
  skillsAddedMsg,
  skillsMoreFiles,
  skillsRemoveAria,
  skillsRemovedMsg,
  skillsResultCount,
} from "./mensajes";
import {
  MAX_QUERY,
  PREVIEW_FILES,
  addSkill,
  assignedRows,
  attentionNotes,
  canAdd,
  focusAfterAdd,
  removeSkill,
  scopeLabel,
} from "./skillsModel";
import type { InstalledSkill } from "./studioTypes";

export interface SkillsProps {
  /** Draft list. */
  skills: string[];
  originalSkills: string[];
  /** The empty-query list, used only to look assigned names up; null while unknown. */
  installed: InstalledSkill[] | null;
  /** What the search shows now (may be the previous query's while a new one loads). */
  results: InstalledSkill[] | null;
  status: "loading" | "ready" | "error";
  errorMessage?: string;
  query: string;
  readOnly: boolean;
  onChange: (skills: string[]) => void;
  onQuery: (q: string) => void;
  onRetry: () => void;
}

const LIST_STYLE = { listStyle: "none", margin: 0, padding: 0 } as const;
const ROW_STYLE = { padding: ".5rem 0", borderTop: "2px solid var(--border)" } as const;
const LINE_STYLE = { display: "flex", flexWrap: "wrap", gap: ".5rem", alignItems: "baseline" } as const;
const DESC_STYLE = { margin: ".2rem 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;

function Notes({ tokens }: { tokens: readonly string[] }) {
  const notes = attentionNotes(tokens);
  if (notes.length === 0) return null;
  return (
    <ul className="small muted">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}

export function Skills(props: SkillsProps) {
  const { skills, originalSkills, installed, results, status, readOnly } = props;
  const uid = useId();
  const searchId = `${uid}-search`;
  const searchRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<number | "search" | null>(null);
  const [announce, setAnnounce] = useState("");

  // Focus is moved after the new list has rendered (the added row's button becomes disabled).
  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null) return;
    pendingFocus.current = null;
    if (target === "search") searchRef.current?.focus();
    else document.getElementById(`${uid}-add-${target}`)?.focus();
  }, [skills, uid]);

  const rows = assignedRows(skills, installed);
  const busy = status === "loading";

  const add = (index: number, name: string) => {
    const next = addSkill(skills, name);
    if (next === skills || !results) return;
    pendingFocus.current = focusAfterAdd(results, next, index);
    setAnnounce(skillsAddedMsg(name));
    props.onChange(next);
  };
  const remove = (name: string) => {
    const next = removeSkill(skills, name);
    if (next === skills) return;
    pendingFocus.current = "search";
    setAnnounce(skillsRemovedMsg(name));
    props.onChange(next);
  };

  return (
    <div className="estudio-skills">
      {readOnly && (
        <p className="panel" role="note">
          {MSG.skillsReadOnly}
        </p>
      )}

      <section className="block" aria-labelledby={`${uid}-assigned`}>
        <h3 id={`${uid}-assigned`}>{MSG.skillsAssignedTitle}</h3>
        {rows.length === 0 ? (
          <div>
            <p className="muted">{MSG.emptyNoSkills}</p>
            {!readOnly && (
              <button type="button" className="chip" onClick={() => searchRef.current?.focus()}>
                {MSG.emptyNoSkillsAction}
              </button>
            )}
          </div>
        ) : (
          <ul style={LIST_STYLE} aria-label={MSG.skillsAssignedLabel}>
            {rows.map((r, i) => {
              const description = r.skill?.description ?? "";
              return (
                <li key={`${r.name}-${i}`} style={ROW_STYLE}>
                  <div style={LINE_STYLE}>
                    <strong>{r.name}</strong>
                    {r.skill && <span className="badge">{scopeLabel(r.skill.scope, r.skill.plugin)}</span>}
                    {r.notInstalled && <span className="badge">{MSG.skillsNotInstalled}</span>}
                    {!originalSkills.includes(r.name) && <span className="badge">{MSG.skillsUnsaved}</span>}
                    {!readOnly && (
                      <button
                        type="button"
                        className="chip"
                        aria-label={skillsRemoveAria(r.name)}
                        onClick={() => remove(r.name)}
                      >
                        {MSG.skillsRemove}
                      </button>
                    )}
                  </div>
                  {description && (
                    <p className="small muted" style={DESC_STYLE} title={description}>
                      {description}
                    </p>
                  )}
                  {r.skill && <Notes tokens={r.skill.attention} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="block" aria-labelledby={`${uid}-search-title`}>
        <h3 id={`${uid}-search-title`}>{MSG.skillsSearchTitle}</h3>
        <div className="field">
          <label htmlFor={searchId}>
            <strong>{MSG.skillsSearchLabel}</strong>
          </label>
          <input
            id={searchId}
            ref={searchRef}
            type="search"
            value={props.query}
            maxLength={MAX_QUERY}
            aria-describedby={`${searchId}-help`}
            onChange={(e) => props.onQuery(e.target.value)}
          />
          <p id={`${searchId}-help`} className="small muted">
            {MSG.skillsSearchHelp}
          </p>
        </div>

        <p role="status" className="small muted">
          {results ? (results.length === 0 ? MSG.skillsNoResults : skillsResultCount(results.length)) : ""}
        </p>
        <p role="status" className="small muted">
          {announce}
        </p>

        {status === "error" && (
          <div className="error-box" role="alert">
            <p>{props.errorMessage ?? MSG.genericError}</p>
            <button type="button" className="btn" onClick={props.onRetry}>
              {MSG.retry}
            </button>
          </div>
        )}
        {results === null && busy && (
          <p role="status" aria-busy="true">
            {MSG.skillsLoading}
          </p>
        )}
        {results !== null && results.length > 0 && (
          <ul
            style={{ ...LIST_STYLE, opacity: busy ? 0.6 : 1 }}
            aria-label={MSG.skillsResultsLabel}
            aria-busy={busy ? true : undefined}
          >
            {results.map((s, i) => {
              const id = `${uid}-result-${i}`;
              const can = canAdd(skills, s.name);
              const files = s.files.slice(0, PREVIEW_FILES);
              return (
                <li key={`${s.scope}|${s.plugin ?? ""}|${s.name}|${i}`} style={ROW_STYLE}>
                  <div style={LINE_STYLE}>
                    <strong>{s.name}</strong>
                    <span className="badge">{scopeLabel(s.scope, s.plugin)}</span>
                    {!readOnly && (
                      <>
                        <button
                          type="button"
                          id={`${uid}-add-${i}`}
                          className="chip"
                          disabled={!can.ok}
                          aria-label={skillsAddAria(s.name)}
                          aria-describedby={!can.ok ? `${id}-reason` : s.needs_attention ? `${id}-confirm` : undefined}
                          onClick={() => add(i, s.name)}
                        >
                          {MSG.skillsAdd}
                        </button>
                        {!can.ok && (
                          <span id={`${id}-reason`} className="small muted">
                            {can.reason}
                          </span>
                        )}
                        {can.ok && s.needs_attention && (
                          <span id={`${id}-confirm`} className="small muted">
                            {MSG.skillsConfirmNote}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  {s.description && (
                    <p className="small muted" style={DESC_STYLE} title={s.description}>
                      {s.description}
                    </p>
                  )}
                  <Notes tokens={s.attention} />
                  <details>
                    <summary>{MSG.skillsPreview}</summary>
                    {s.description && <p className="small">{s.description}</p>}
                    {files.length > 0 && (
                      <>
                        <p className="small muted">{MSG.skillsFiles}</p>
                        <ul>
                          {files.map((f, n) => (
                            <li key={`${f}-${n}`}>
                              <code>{f}</code>
                            </li>
                          ))}
                        </ul>
                        {s.files.length > files.length && (
                          <p className="small muted">{skillsMoreFiles(s.files.length - files.length)}</p>
                        )}
                      </>
                    )}
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
