// Confirmation before saving the owner's draft over a file that changed outside the app.
import { useId, useState } from "react";
import { Dialog } from "./Dialog";
import { shouldSubmit } from "./dialogModel";
import { MSG } from "./mensajes";
import { canConfirmOverwrite } from "./sobrescribirModel";

export interface SobrescribirDialogProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function SobrescribirDialog(props: SobrescribirDialogProps) {
  // Mounted only while open, so the checkbox starts unticked on every opening.
  if (!props.open) return null;
  return <Body {...props} />;
}

function Body({ onConfirm, onCancel }: SobrescribirDialogProps) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const reasonId = `${useId()}-reason`;
  const verdict = canConfirmOverwrite(acknowledged);
  return (
    <Dialog open kind="sobrescribir" title={MSG.overwriteTitle} description={MSG.overwriteText} onClose={onCancel}>
      <label className="check-row">
        <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />{" "}
        {MSG.overwriteAck}
      </label>
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel} data-autofocus="">
          {MSG.confirmCancel}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          aria-disabled={verdict.ok ? undefined : "true"}
          aria-describedby={verdict.ok ? undefined : reasonId}
          onClick={() => {
            if (!shouldSubmit({ ok: verdict.ok, submitted })) return;
            setSubmitted(true);
            onConfirm();
          }}
        >
          {MSG.overwriteConfirm}
        </button>
      </div>
      {!verdict.ok && (
        <p id={reasonId} className="small muted">
          {verdict.reason}
        </p>
      )}
    </Dialog>
  );
}
