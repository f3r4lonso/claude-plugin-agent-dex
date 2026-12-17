// Banners and notices of the save flow. Presentational: everything arrives as props so it renders statically.
import type { ReactNode, Ref } from "react";
import type { EditorState } from "./estudioState";
import { hasRescued, isDirty } from "./estudioState";
import {
  canUndo,
  conflictOptions,
  externalLoadLabel,
  noticeVisible,
  rescuedDraftToText,
  topAlert,
  type CopyResult,
  type Notice,
} from "./guardarModel";
import { MSG, rescuedLabel, saved } from "./mensajes";

export interface AvisosProps {
  state: EditorState;
  notice: Notice | null;
  /** draftVersion of the draft whose save failed validation, or null. */
  invalidAttempt: number | null;
  copyStatus: CopyResult | null;
  undoBusy: boolean;
  /** Receives focus when a conflict appears (see focusPolicy). */
  conflictRef?: Ref<HTMLDivElement>;
  onLoadNew: () => void;
  onViewDiff: () => void;
  onKeepMine: () => void;
  onRetryLocked: () => void;
  onDismissAlert: () => void;
  onDismissExternal: () => void;
  onUndo: () => void;
  onDismissNotice: () => void;
  onCopy: (index: number) => void;
  onDismissRescued: () => void;
}

const isErrorNotice = (n: Notice): boolean => n.kind === "undo-error" || n.kind === "revert-error";

function Btn({ children, onClick, primary }: { children: ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button type="button" className={`btn${primary ? " btn-primary" : ""}`} onClick={onClick}>
      {children}
    </button>
  );
}

export function Avisos(p: AvisosProps) {
  const { state } = p;
  const options = conflictOptions(state);
  const inConflict = state.phase === "conflicto";
  const external = !inConflict && state.external !== null && options.length > 0;
  const alert = topAlert(state, p.invalidAttempt);
  const showNotice = noticeVisible(p.notice, state) ? p.notice : null;
  const rescued = hasRescued(state);
  const nothing = !inConflict && !external && state.phase !== "bloqueado" && !alert && !showNotice && !rescued;
  if (nothing) return null;
  return (
    <div className="estudio-avisos">
      {inConflict && (
        <div className="estudio-aviso estudio-aviso-alert" role="alert" tabIndex={-1} ref={p.conflictRef} aria-label={MSG.conflictRegion}>
          <p>
            <strong>{MSG.conflictBanner}</strong>
          </p>
          <div className="actions">
            {options.includes("load-new") && (
              <Btn onClick={p.onLoadNew} primary>
                {MSG.conflictLoadNew}
              </Btn>
            )}
            {options.includes("view-diff") && <Btn onClick={p.onViewDiff}>{MSG.conflictViewDiff}</Btn>}
            {options.includes("keep-mine") && <Btn onClick={p.onKeepMine}>{MSG.conflictOverwrite}</Btn>}
          </div>
          <p className="small muted">
            {MSG.conflictLoadNewHelp}
            {options.includes("keep-mine") && <> {MSG.conflictOverwriteHelp}</>}
          </p>
        </div>
      )}
      {external && (
        <div className="estudio-aviso" role="status" aria-label={MSG.conflictRegion}>
          <p>
            <strong>{MSG.conflictBanner}</strong>
          </p>
          <div className="actions">
            <Btn onClick={p.onLoadNew} primary>
              {externalLoadLabel(isDirty(state))}
            </Btn>
            <Btn onClick={p.onViewDiff}>{MSG.conflictViewDiff}</Btn>
            <Btn onClick={p.onDismissExternal}>{MSG.dismissNotice}</Btn>
          </div>
        </div>
      )}
      {state.phase === "bloqueado" && (
        <div className="estudio-aviso estudio-aviso-alert" role="alert">
          <p>
            <strong>{MSG.fileLocked}</strong>
          </p>
          <div className="actions">
            <Btn onClick={p.onRetryLocked} primary>
              {MSG.fileLockedAction}
            </Btn>
          </div>
        </div>
      )}
      {alert && (
        <div className="estudio-aviso estudio-aviso-alert" role="alert" aria-label={MSG.saveAlertLabel}>
          {alert.kind === "message" ? (
            <p>{alert.text}</p>
          ) : (
            <>
              <p>
                <strong>{MSG.invalidAlertTitle}</strong>
              </p>
              <ul>
                {alert.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </>
          )}
          <div className="actions">
            <Btn onClick={p.onDismissAlert}>{MSG.dismissNotice}</Btn>
          </div>
        </div>
      )}
      {showNotice && (
        <div
          className={`estudio-aviso${isErrorNotice(showNotice) ? " estudio-aviso-alert" : ""}`}
          role={isErrorNotice(showNotice) ? "alert" : "status"}
        >
          <p>
            {showNotice.kind === "saved" && saved()}
            {showNotice.kind === "unchanged" && MSG.savedNothing}
            {showNotice.kind === "undone" && MSG.undone}
            {showNotice.kind === "restored" && MSG.restored}
            {(showNotice.kind === "undo-error" || showNotice.kind === "revert-error") && showNotice.text}
          </p>
          <div className="actions">
            {canUndo(showNotice) && (
              <Btn onClick={p.onUndo}>{p.undoBusy ? MSG.undoWorking : MSG.undo}</Btn>
            )}
            <Btn onClick={p.onDismissNotice}>{MSG.dismissNotice}</Btn>
          </div>
        </div>
      )}
      {rescued && (
        <details className="estudio-aviso estudio-rescatados">
          <summary>{MSG.rescuedTitle}</summary>
          <p className="small muted">{MSG.rescuedHelp}</p>
          {state.rescuedDrafts.map((d, i) => (
            <div key={i} className="estudio-rescatado">
              <p>
                <strong>{rescuedLabel(i + 1)}</strong>{" "}
                <button
                  type="button"
                  className="btn"
                  aria-label={`${MSG.rescuedCopy} ${rescuedLabel(i + 1).toLowerCase()}`}
                  onClick={() => p.onCopy(i)}
                >
                  {MSG.rescuedCopy}
                </button>
              </p>
              <pre className="code-block" tabIndex={0}>
                {rescuedDraftToText(d)}
              </pre>
            </div>
          ))}
          {p.copyStatus && (
            <p role="status" className="small">
              {p.copyStatus === "copied" ? MSG.rescuedCopied : MSG.rescuedCopyFailed}
            </p>
          )}
          <div className="actions">
            <Btn onClick={p.onDismissRescued}>{MSG.rescuedDiscard}</Btn>
          </div>
        </details>
      )}
    </div>
  );
}
