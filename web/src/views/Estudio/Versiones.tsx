// Versiones tab: the history of the agent file (every save creates a version with a verified backup).
// Presentational: the container (Estudio.tsx) loads the list and wires compare / revert / label.
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { MSG, compareAria, labelCounter, markAria, revertAria } from "./mensajes";
import type { VersionMeta } from "./studioTypes";
import { formatAbsolute, labelLength, LABEL_MAX, relativeTime, rowModel, sanitizeLabel, type RowModel } from "./versionesModel";

export interface VersionesProps {
  versions: VersionMeta[] | null;
  status: "loading" | "ready" | "error";
  errorMessage?: string;
  /** Hash of the file the editor is based on. */
  currentHash: string;
  isDirty: boolean;
  readOnly: boolean;
  /** Epoch seconds; defaults to the clock. Injected so the render is deterministic in tests. */
  now?: number;
  onCompare: (versionId: string) => void;
  onRevert: (versionId: string) => void;
  /** Resolves to an error message, or null when the label was saved. */
  onLabel: (versionId: string, label: string | null) => Promise<string | null>;
  onRetry: () => void;
}

const LIST_STYLE = { listStyle: "none", margin: 0, padding: 0 } as const;
const ROW_STYLE = { padding: ".6rem 0", borderTop: "2px solid var(--border)" } as const;
const LINE_STYLE = { display: "flex", flexWrap: "wrap", gap: ".5rem", alignItems: "baseline" } as const;
const NOTE_STYLE = { margin: ".25rem 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;

export function Versiones(props: VersionesProps) {
  const { versions, status } = props;
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [labelError, setLabelError] = useState<string | null>(null);
  const uid = useId();
  const now = props.now ?? Date.now() / 1000;

  if (versions === null) {
    return (
      <div className="estudio-versiones">
        <p>{MSG.versionsIntro}</p>
        {status === "error" ? (
          <div className="error-box" role="alert">
            <p>{props.errorMessage ?? MSG.genericError}</p>
            <button type="button" className="btn" onClick={props.onRetry}>
              {MSG.retry}
            </button>
          </div>
        ) : (
          <p role="status" aria-busy="true">
            {MSG.versionsLoading}
          </p>
        )}
      </div>
    );
  }

  const rows = rowModel(versions, props.currentHash, props.isDirty, props.readOnly);
  const closeEditor = (id: string) => {
    setEditing(null);
    setLabelError(null);
    // Give focus back to the button that opened the editor.
    window.setTimeout(() => document.getElementById(`${uid}-mark-${id}`)?.focus(), 0);
  };
  const save = async (id: string, label: string | null) => {
    setBusy(true);
    setLabelError(null);
    const error = await props.onLabel(id, label);
    setBusy(false);
    if (error) setLabelError(error);
    else closeEditor(id);
  };

  return (
    <div className="estudio-versiones">
      <p>{MSG.versionsIntro}</p>
      {rows.length === 0 ? (
        <p className="muted">{MSG.versionsEmpty}</p>
      ) : (
        <ul style={LIST_STYLE} aria-label={MSG.versionsListLabel}>
          {rows.map((row, i) => (
            <Row
              key={row.id}
              row={row}
              meta={versions[i]!}
              now={now}
              uid={uid}
              readOnly={props.readOnly}
              editing={editing === row.id}
              busy={busy}
              labelError={editing === row.id ? labelError : null}
              onCompare={props.onCompare}
              onRevert={props.onRevert}
              onOpenEditor={(id) => {
                setLabelError(null);
                setEditing(id);
              }}
              onCancelEditor={closeEditor}
              onSaveLabel={save}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

interface RowProps {
  row: RowModel;
  meta: VersionMeta;
  now: number;
  uid: string;
  readOnly: boolean;
  editing: boolean;
  busy: boolean;
  labelError: string | null;
  onCompare: (id: string) => void;
  onRevert: (id: string) => void;
  onOpenEditor: (id: string) => void;
  onCancelEditor: (id: string) => void;
  onSaveLabel: (id: string, label: string | null) => void;
}

function Row({ row, meta, now, uid, editing, busy, labelError, ...rest }: RowProps) {
  const absolute = formatAbsolute(row.at);
  const reasonId = `${uid}-reason-${row.id}`;
  const revertDisabled = row.revert.visible && !row.revert.enabled;
  return (
    <li style={ROW_STYLE} data-version={row.id}>
      <div style={LINE_STYLE}>
        <strong>
          <time title={absolute} dateTime={Number.isFinite(row.at) ? new Date(row.at * 1000).toISOString() : undefined}>
            {relativeTime(row.at, now)}
          </time>
          <span className="sr-only"> ({absolute})</span>
        </strong>
        <span className="small muted">{row.sourceLabel}</span>
        {row.isCurrent && <span className="badge">{MSG.versionsCurrent}</span>}
        {row.labelBadge && <span className="badge">{row.labelBadge}</span>}
      </div>
      {row.note && (
        <p style={NOTE_STYLE} title={row.note}>
          {row.note}
        </p>
      )}
      <p className="small muted" style={{ margin: ".25rem 0" }}>
        {row.sizeLabel} · <code className="code-inline">{row.shortHash}</code>
      </p>
      <div className="actions" style={{ marginTop: ".25rem" }}>
        <button type="button" className="btn" aria-label={compareAria(absolute)} onClick={() => rest.onCompare(row.id)}>
          {MSG.versionsCompare}
        </button>
        {row.revert.visible && (
          <button
            type="button"
            className="btn"
            aria-label={revertAria(absolute)}
            aria-disabled={revertDisabled ? "true" : undefined}
            aria-describedby={revertDisabled ? reasonId : undefined}
            onClick={revertDisabled ? undefined : () => rest.onRevert(row.id)}
          >
            {MSG.versionsRevert}
          </button>
        )}
        <button
          type="button"
          className="btn"
          id={`${uid}-mark-${row.id}`}
          aria-label={markAria(absolute)}
          aria-expanded={editing}
          onClick={() => rest.onOpenEditor(row.id)}
        >
          {MSG.versionsMark}
        </button>
      </div>
      {revertDisabled && (
        <p id={reasonId} className="small muted" style={{ margin: ".25rem 0 0" }}>
          {row.revert.reason}
        </p>
      )}
      {editing && (
        <LabelEditor
          key={row.id}
          idPrefix={`${uid}-${row.id}`}
          value={meta.label}
          busy={busy}
          error={labelError}
          onSave={(label) => rest.onSaveLabel(row.id, label)}
          onRemove={() => rest.onSaveLabel(row.id, null)}
          onCancel={() => rest.onCancelEditor(row.id)}
        />
      )}
    </li>
  );
}

export interface LabelEditorProps {
  value: string | null;
  busy: boolean;
  error: string | null;
  idPrefix: string;
  onSave: (label: string | null) => void;
  onRemove: () => void;
  onCancel: () => void;
}

/** Small inline editor of a version's label: a real <label>, a 60-character input with counter, Enter saves, Escape cancels. */
export function LabelEditor({ value, busy, error, idPrefix, onSave, onRemove, onCancel }: LabelEditorProps) {
  const [text, setText] = useState(value ?? "");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const inputId = `${idPrefix}-label`;
  const helpId = `${idPrefix}-help`;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    onSave(sanitizeLabel(text));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };
  return (
    <form className="field block" onSubmit={submit} style={{ marginTop: ".5rem" }}>
      <label htmlFor={inputId}>{MSG.labelFieldLabel}</label>
      <span id={helpId} className="small muted">
        {MSG.labelHelp}
      </span>
      <div style={LINE_STYLE}>
        <input
          ref={input}
          id={inputId}
          type="text"
          value={text}
          maxLength={LABEL_MAX}
          autoComplete="off"
          aria-describedby={helpId}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <span className="small muted" aria-live="polite">
          {labelCounter(labelLength(text), LABEL_MAX)}
        </span>
      </div>
      {error && (
        <p className="small" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="btn btn-primary" aria-disabled={busy ? "true" : undefined}>
          {busy ? MSG.labelSaving : MSG.labelSave}
        </button>
        {value !== null && (
          <button type="button" className="btn" aria-disabled={busy ? "true" : undefined} onClick={busy ? undefined : onRemove}>
            {MSG.labelRemove}
          </button>
        )}
        <button type="button" className="btn" onClick={onCancel}>
          {MSG.labelCancel}
        </button>
      </div>
    </form>
  );
}
