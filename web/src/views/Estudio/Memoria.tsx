// Memoria tab: the lessons stored in the agent's managed block, with a per-lesson "Quitar".
// Presentational: the container (Estudio.tsx) fetches the memory and wires the removal.
import { useEffect, useId, useRef, useState } from "react";
import {
  focusAfterClose,
  lessonRows,
  type ConfirmState,
  type FocusTarget,
  type MemoryStatus,
  type RemoveGate,
} from "./memoriaModel";
import { MSG, memoriaRemoveAria } from "./mensajes";
import type { MemoryOut } from "./studioTypes";

export interface MemoriaProps {
  status: MemoryStatus;
  memory: MemoryOut | null;
  errorMessage?: string;
  canRemove: RemoveGate;
  confirm: ConfirmState;
  message: { kind: "ok" | "error"; text: string } | null;
  onAsk: (index: number, id: string) => void;
  onCancel: () => void;
  /** Resolves when the removal finished (any outcome), so focus can be restored. */
  onConfirm: () => void | Promise<unknown>;
  onRetry: () => void;
  onDismissMessage: () => void;
}

const LIST_STYLE = { listStyle: "none", margin: 0, padding: 0 } as const;
const ROW_STYLE = { padding: ".6rem 0", borderTop: "2px solid var(--border)" } as const;
const LINE_STYLE = { display: "flex", flexWrap: "wrap", gap: ".5rem", alignItems: "baseline", justifyContent: "space-between" } as const;

export function Memoria(props: MemoriaProps) {
  const { status, memory, canRemove, confirm } = props;
  const uid = useId();
  const reasonId = `${uid}-reason`;
  const listRef = useRef<HTMLUListElement>(null);
  const emptyRef = useRef<HTMLParagraphElement>(null);
  const buttons = useRef<Map<number, HTMLButtonElement>>(new Map());
  const cancelRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<FocusTarget | "confirm" | null>(null);
  const [, bump] = useState(0);

  // Applies a focus request after the render that made its target exist.
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === "confirm") cancelRef.current?.focus();
    else if (target.target === "button") buttons.current.get(target.index)?.focus();
    else if (target.target === "list") listRef.current?.focus();
    else emptyRef.current?.focus();
  });

  if (status === "loading" && !memory) {
    return (
      <div className="estudio-memoria">
        <p>{MSG.memoriaIntro}</p>
        <p role="status">{MSG.memoriaLoading}</p>
      </div>
    );
  }
  if (!memory) {
    return (
      <div className="estudio-memoria">
        <p>{MSG.memoriaIntro}</p>
        <div className="error-box" role="alert">
          <p>{props.errorMessage ?? MSG.genericError}</p>
          <button type="button" className="btn" onClick={props.onRetry}>
            {MSG.retry}
          </button>
        </div>
      </div>
    );
  }

  const rows = lessonRows(memory.lessons);
  const busy = confirm.kind === "removing";
  const disabled = !canRemove.ok || busy;
  const showReason = !canRemove.ok && !canRemove.hidden && canRemove.reason;

  const ask = (index: number, id: string) => {
    if (disabled) return;
    pendingFocus.current = "confirm";
    props.onAsk(index, id);
  };
  const cancel = (index: number) => {
    pendingFocus.current = focusAfterClose("cancel", index, rows.length);
    props.onCancel();
  };
  const confirmRemoval = () => {
    if (confirm.kind !== "confirm") return;
    const index = confirm.index;
    void Promise.resolve(props.onConfirm()).then(() => {
      pendingFocus.current = focusAfterClose("removed", index, Math.max(rows.length - 1, 0));
      bump((n) => n + 1);
    });
  };

  return (
    <div className="estudio-memoria" aria-busy={status === "refreshing" ? "true" : undefined}>
      <p>{MSG.memoriaIntro}</p>
      {memory.warnings.length > 0 && (
        <div role="status" className="estudio-memoria-warnings">
          {memory.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
        </div>
      )}
      {props.message &&
        (props.message.kind === "error" ? (
          <div className="error-box" role="alert">
            <p>{props.message.text}</p>
            <button type="button" className="btn" onClick={props.onDismissMessage}>
              {MSG.dismissNotice}
            </button>
          </div>
        ) : (
          <div role="status">
            <p>{props.message.text}</p>
          </div>
        ))}
      {showReason && (
        <p id={reasonId} className="muted">
          {canRemove.reason}
        </p>
      )}
      {rows.length === 0 ? (
        <p ref={emptyRef} tabIndex={-1}>
          {MSG.memoriaEmpty}
        </p>
      ) : (
        <ul
          ref={listRef}
          tabIndex={-1}
          aria-label={MSG.memoriaListLabel}
          style={status === "refreshing" ? { ...LIST_STYLE, opacity: 0.6 } : LIST_STYLE}
        >
          {rows.map((row) => {
            const asked = confirm.kind !== "idle" && confirm.index === row.index && confirm.id === row.id;
            const removingThis = asked && confirm.kind === "removing";
            return (
              <li key={row.id} style={ROW_STYLE}>
                <div style={LINE_STYLE}>
                  <span>{row.text}</span>
                  {!canRemove.hidden && (
                    <button
                      type="button"
                      className="btn"
                      ref={(el) => {
                        if (el) buttons.current.set(row.index, el);
                        else buttons.current.delete(row.index);
                      }}
                      aria-label={memoriaRemoveAria(row.text)}
                      aria-disabled={disabled ? "true" : undefined}
                      aria-describedby={showReason ? reasonId : undefined}
                      onClick={() => ask(row.index, row.id)}
                    >
                      {removingThis ? MSG.memoriaRemoving : MSG.memoriaRemove}
                    </button>
                  )}
                </div>
                {asked && (
                  <div role="group" aria-label={MSG.memoriaConfirmGroup} style={{ marginTop: ".4rem" }}>
                    <p>{MSG.memoriaConfirmText}</p>
                    <button
                      type="button"
                      className="btn"
                      aria-disabled={busy ? "true" : undefined}
                      onClick={() => !busy && confirmRemoval()}
                    >
                      {busy ? MSG.memoriaRemoving : MSG.memoriaConfirmYes}
                    </button>{" "}
                    <button
                      type="button"
                      className="btn"
                      ref={cancelRef}
                      aria-disabled={busy ? "true" : undefined}
                      onClick={() => !busy && cancel(row.index)}
                    >
                      {MSG.memoriaCancel}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
