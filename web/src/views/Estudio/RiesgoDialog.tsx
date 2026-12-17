// Confirmation dialog for changes that give the agent more power. Controlled and reusable (U8 wires it to Guardar).
import { useId, useState } from "react";
import { Dialog } from "./Dialog";
import { RiskList } from "./Diff";
import { MSG } from "./mensajes";
import { initialFocusTarget, shouldSubmit } from "./dialogModel";
import { canConfirm, confirmPayload, needsTypedName, riskSetKey, type ConfirmPayload } from "./riesgosModel";
import type { Risk } from "./studioTypes";

export interface RiesgoDialogProps {
  open: boolean;
  agentName: string;
  risks: Risk[];
  onConfirm: (payload: ConfirmPayload) => void;
  onCancel: () => void;
}

export function RiesgoDialog(props: RiesgoDialogProps) {
  // The body is mounted only while open (reset on every opening) and keyed by the risk set (reset when it changes).
  // With no risks there is nothing to confirm, so nothing is rendered.
  if (!props.open || props.risks.length === 0) return null;
  return <Body key={riskSetKey(props.risks)} {...props} />;
}

function Body({ agentName, risks, onConfirm, onCancel }: RiesgoDialogProps) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [typed, setTyped] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const uid = useId();
  const nameId = `${uid}-name`;
  const reasonId = `${uid}-reason`;
  const needName = needsTypedName(risks);
  const verdict = canConfirm(risks, acknowledged, typed, agentName);
  return (
    <Dialog open kind="riesgos" title={MSG.confirmTitle} description={MSG.riskDescription} onClose={onCancel}>
      <RiskList risks={risks} />
      <label className="check-row">
        <input
          type="checkbox"
          checked={acknowledged}
          onChange={(e) => setAcknowledged(e.target.checked)}
        />{" "}
        {MSG.riskAck}
      </label>
      {needName && (
        <div className="field block">
          <label htmlFor={nameId}>{MSG.riskNameLabel}</label>
          <span className="small muted">
            {MSG.riskNameHelp} <strong className="code-inline">{agentName}</strong>
          </span>
          <input
            id={nameId}
            type="text"
            value={typed}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel} {...(initialFocusTarget({ hasExtremeRisk: needName }) === "cancel" ? { "data-autofocus": "" } : {})}>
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
            onConfirm(confirmPayload(risks, typed));
          }}
        >
          {MSG.riskConfirmSave}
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
