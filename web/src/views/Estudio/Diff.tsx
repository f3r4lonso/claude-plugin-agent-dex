// Readable before/after: summary phrases first, then the line-by-line diff. Presentational only.
import { parseHunks, type DiffRow } from "./diffModel";
import { MSG } from "./mensajes";
import { riskLevelLabel } from "./riesgosModel";
import type { Risk } from "./studioTypes";

export interface DiffProps {
  changes: string[];
  hunks: string[];
  risks: Risk[];
}

export function RiskList({ risks, label }: { risks: Risk[]; label?: string }) {
  return (
    <ul className="risk-list" aria-label={label ?? MSG.riskListLabel}>
      {risks.map((r) => (
        <li key={r.id} className={`risk risk-${r.level}`}>
          <strong className="risk-level">{riskLevelLabel(r.level)}</strong> {r.text}
        </li>
      ))}
    </ul>
  );
}

function Row({ row }: { row: DiffRow }) {
  if (row.kind === "hunk" || row.kind === "meta") {
    return <span className={`diff-row diff-${row.kind}`}>{row.text}</span>;
  }
  const mark = row.kind === "add" ? "+" : row.kind === "del" ? "−" : " ";
  const word = row.kind === "add" ? MSG.diffAdded : row.kind === "del" ? MSG.diffRemoved : null;
  return (
    <span className={`diff-row diff-${row.kind}`}>
      <span className="diff-no" aria-hidden="true">
        {row.oldNo ?? ""}
      </span>
      <span className="diff-no" aria-hidden="true">
        {row.newNo ?? ""}
      </span>
      <span className="diff-mark" aria-hidden="true">
        {mark}
      </span>
      {word && <span className="sr-only">{word}: </span>}
      <span className="diff-text">{row.text}</span>
    </span>
  );
}

export function Diff({ changes, hunks, risks }: DiffProps) {
  const rows = parseHunks(hunks);
  const empty = changes.length === 0 && rows.length === 0;
  return (
    <div className="diff-view">
      {empty && <p>{MSG.diffEmpty}</p>}
      {changes.length > 0 && (
        <>
          <h3>{MSG.diffSummaryTitle}</h3>
          <ul>
            {changes.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </>
      )}
      {rows.length > 0 && (
        <>
          <h3>{MSG.diffLinesTitle}</h3>
          <pre className="diff" tabIndex={0} aria-label={MSG.diffLinesLabel}>
            {rows.map((row, i) => (
              <Row key={i} row={row} />
            ))}
          </pre>
        </>
      )}
      {risks.length > 0 && (
        <>
          <h3>{MSG.diffRisksTitle}</h3>
          <RiskList risks={risks} />
        </>
      )}
    </div>
  );
}
