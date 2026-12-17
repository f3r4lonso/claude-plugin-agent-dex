// Identidad tab: name, "cuándo usarlo", model and colour. Presentational: the container wires it to the store.
import { useState, type ReactNode } from "react";
import type { FieldKey } from "./estudioState";
import {
  colorLabel,
  colorOptions,
  descriptionCounter,
  fieldIssues,
  modelChoice,
  modelInputChange,
  modelOptions,
  modelSelectState,
  OTHER_MODEL,
  summaryMessages,
  type Issue,
} from "./identidadModel";
import { MSG, descriptionCount } from "./mensajes";
import type { Catalog } from "./studioTypes";

export interface IdentidadProps {
  draft: { name?: string | null; description?: string | null; model?: string | null; color?: string | null };
  /** Name of the loaded file: an unchanged name that breaks the recommendation is only warned about. */
  originalName?: string | null;
  catalog: Catalog | null;
  /** True while the catalog could not be loaded: shows the fallback message. Defaults to catalog === null. */
  catalogFailed?: boolean;
  readOnly: boolean;
  /** Server validation; only used for the summary at the top. */
  validation: { errors: string[]; warnings: string[] } | null;
  onChange: (key: FieldKey, value: string | null) => void;
}

const SWATCH: Record<string, string> = {
  red: "#d64545",
  blue: "#3b6fd4",
  green: "#2f9e5b",
  yellow: "#e0b422",
  purple: "#8a52d0",
  orange: "#e07a22",
  pink: "#d9559b",
  cyan: "#22a8c4",
};

function Messages({ id, issues }: { id: string; issues: Issue[] }) {
  return (
    <>
      {issues.map((i, n) =>
        i.level === "error" ? (
          <p key={n} id={`${id}-${n}`} role="alert" className="small field-error">
            {i.message}
          </p>
        ) : (
          <p key={n} id={`${id}-${n}`} role="status" className="small muted">
            {i.message}
          </p>
        ),
      )}
    </>
  );
}

function describedBy(...ids: Array<string | false>): string {
  return ids.filter(Boolean).join(" ");
}

interface FieldProps {
  id: string;
  label: string;
  help: string;
  issues: Issue[];
  extra?: ReactNode;
  children: (a: { describedBy: string; invalid: true | undefined }) => ReactNode;
}

function Field({ id, label, help, issues, extra, children }: FieldProps) {
  const ids = describedBy(
    `${id}-help`,
    ...issues.map((_, n) => `${id}-msg-${n}`),
    ...(extra ? [`${id}-extra`] : []),
  );
  const invalid = issues.some((i) => i.level === "error") ? true : undefined;
  return (
    <div className="field block">
      <label htmlFor={id}>
        <strong>{label}</strong>
      </label>
      {children({ describedBy: ids, invalid })}
      <p id={`${id}-help`} className="small muted">
        {help}
      </p>
      {extra}
      <Messages id={`${id}-msg`} issues={issues} />
    </div>
  );
}

export function Identidad({ draft, originalName, catalog, catalogFailed, readOnly, validation, onChange }: IdentidadProps) {
  const name = draft.name ?? "";
  const description = draft.description ?? "";
  const model = draft.model ?? "";
  const color = draft.color ?? "";
  const issues = fieldIssues(draft, catalog, originalName);
  // Only remembers "Otro" was picked while the value is still an alias; the panel is keyed by agent id.
  const [otherPicked, setOtherPicked] = useState(false);
  const ms = modelSelectState(draft.model, catalog, otherPicked);
  const showCustom = ms.showInput;
  const counter = descriptionCounter(description);
  const failed = catalogFailed ?? catalog === null;

  const { errors, warnings } = summaryMessages(validation, issues);
  const set = (key: FieldKey) => (value: string) => onChange(key, value === "" ? null : value);

  const modelInputIssues = issues.model;

  return (
    <div className="estudio-identidad">
      {readOnly && (
        <p className="panel" role="note">
          {MSG.identityReadOnly}
        </p>
      )}
      {failed && (
        <p className="small muted" role="status">
          {MSG.identityCatalogError}
        </p>
      )}
      {(errors.length > 0 || warnings.length > 0) && (
        <div className="panel" role="group" aria-label={MSG.identitySummaryLabel}>
          {errors.length > 0 && (
            <>
              <p>
                <strong>{MSG.validationSummaryTitle}</strong>
              </p>
              <ul role="alert">
                {errors.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </>
          )}
          {warnings.length > 0 && (
            <ul role="status">
              {warnings.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Field id="identidad-name" label={MSG.nameLabel} help={MSG.nameHelp} issues={issues.name}>
        {(a) => (
          <input
            id="identidad-name"
            type="text"
            value={name}
            required
            readOnly={readOnly}
            aria-invalid={a.invalid}
            aria-describedby={a.describedBy}
            onChange={(e) => onChange("name", e.target.value)}
          />
        )}
      </Field>

      <Field
        id="identidad-description"
        label={MSG.descriptionLabel}
        help={MSG.descriptionHelp}
        issues={issues.description}
        extra={
          <p id="identidad-description-extra" className={`small${counter.over ? "" : " muted"}`}>
            {descriptionCount(counter.count)}
          </p>
        }
      >
        {(a) => (
          <textarea
            id="identidad-description"
            rows={4}
            value={description}
            required
            readOnly={readOnly}
            aria-invalid={a.invalid}
            aria-describedby={a.describedBy}
            onChange={(e) => onChange("description", e.target.value)}
          />
        )}
      </Field>

      <Field id="identidad-model" label={MSG.modelLabel} help={MSG.modelHelp} issues={showCustom ? [] : issues.model}>
        {(a) =>
          catalog ? (
            <select
              id="identidad-model"
              value={ms.select}
              disabled={readOnly}
              aria-invalid={a.invalid}
              aria-describedby={a.describedBy}
              onChange={(e) => {
                const c = modelChoice(e.target.value, model);
                setOtherPicked(c.otherPicked);
                if (c.value !== undefined) onChange("model", c.value);
              }}
            >
              {modelOptions(catalog, model).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
              <option value={OTHER_MODEL}>{MSG.modelOther}</option>
            </select>
          ) : (
            <input
              id="identidad-model"
              type="text"
              value={model}
              readOnly={readOnly}
              aria-describedby={a.describedBy}
              onChange={(e) => set("model")(e.target.value)}
            />
          )
        }
      </Field>
      {showCustom && (
        <Field id="identidad-model-other" label={MSG.modelOtherLabel} help={MSG.modelOtherHelp} issues={modelInputIssues}
          extra={ms.hint ? <p id="identidad-model-other-extra" className="small muted">{MSG.modelNoModelHint}</p> : undefined}>
          {(a) => (
            <input
              id="identidad-model-other"
              type="text"
              value={ms.input}
              readOnly={readOnly}
              aria-describedby={a.describedBy}
              onChange={(e) => {
                setOtherPicked(true);
                onChange("model", modelInputChange(e.target.value));
              }}
            />
          )}
        </Field>
      )}

      <Field
        id="identidad-color"
        label={MSG.colorLabel}
        help={MSG.colorHelp}
        issues={issues.color}
        extra={
          color ? (
            <p id="identidad-color-extra" className="small">
              <span
                className="swatch"
                aria-hidden="true"
                style={{
                  display: "inline-block",
                  width: "0.9em",
                  height: "0.9em",
                  marginRight: "0.4em",
                  border: "2px solid var(--border)",
                  background: SWATCH[color] ?? "transparent",
                }}
              ></span>
              <span>{colorLabel(color)}</span>
            </p>
          ) : undefined
        }
      >
        {(a) =>
          catalog ? (
            <select
              id="identidad-color"
              value={color}
              disabled={readOnly}
              aria-invalid={a.invalid}
              aria-describedby={a.describedBy}
              onChange={(e) => set("color")(e.target.value)}
            >
              {colorOptions(catalog, color).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="identidad-color"
              type="text"
              value={color}
              readOnly={readOnly}
              aria-describedby={a.describedBy}
              onChange={(e) => set("color")(e.target.value)}
            />
          )
        }
      </Field>
    </div>
  );
}
