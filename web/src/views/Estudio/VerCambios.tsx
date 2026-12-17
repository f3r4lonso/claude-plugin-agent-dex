// "Ver cambios" panel: a read-only dialog around Diff. It never changes the draft.
import { Dialog } from "./Dialog";
import { Diff } from "./Diff";
import type { PanelState } from "./diffPanelState";
import { MSG } from "./mensajes";

export interface VerCambiosProps {
  panel: PanelState;
  onRetry: () => void;
  onClose: () => void;
}

export function VerCambios({ panel, onRetry, onClose }: VerCambiosProps) {
  return (
    <Dialog
      open={panel.open}
      title={panel.title ?? MSG.diffTitle}
      description={panel.intro ?? MSG.diffIntro}
      kind="verCambios"
      onClose={onClose}
    >
      {panel.status === "loading" && (
        <p role="status" aria-busy="true">
          {MSG.diffLoading}
        </p>
      )}
      {panel.status === "error" && (
        <div className="error-box" role="alert">
          <p>{panel.message ?? MSG.genericError}</p>
          <button type="button" className="btn" onClick={onRetry}>
            {MSG.retry}
          </button>
        </div>
      )}
      {panel.status === "ok" && panel.diff && (
        <Diff changes={panel.diff.changes} hunks={panel.diff.hunks} risks={panel.diff.risks} />
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose} data-autofocus="">
          {MSG.diffClose}
        </button>
      </div>
    </Dialog>
  );
}
