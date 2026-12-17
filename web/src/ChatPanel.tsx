// Reusable rendering of one session conversation: transcript, status line and composer.
// Extracted from views/Resource.tsx (the normal chat) without changing its markup; the Estudio's "Probar" panel reuses it.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, errorMessage } from "./api";
import { seedSessionEvents, useLive } from "./live";
import { Empty, ErrorBox, money, useNow } from "./ui";
import type { SessionEvent, SessionInfo } from "./types";
import { Permission } from "./views/Bandeja";

/** Statuses after which a session cannot take more messages. */
export const ENDED_STATUSES = ["done", "limit", "error", "cancelled"] as const;

export function isEnded(info: Pick<SessionInfo, "status"> | undefined | null): boolean {
  return !!info && (ENDED_STATUSES as readonly string[]).includes(info.status);
}

export function isBusy(info: Pick<SessionInfo, "status"> | undefined | null): boolean {
  return info?.status === "running";
}

/** The "Estado: ..." line under the transcript. */
export function statusLine(info: Pick<SessionInfo, "status" | "cost_usd" | "max_budget_usd" | "max_turns">): string {
  return `Estado: ${info.status} · ${money(info.cost_usd)} de ${money(info.max_budget_usd)} · máx. ${info.max_turns} turnos`;
}

/** The note shown for a finished turn. */
export function resultNote(e: Pick<SessionEvent, "limit" | "is_error" | "cost_usd" | "turns">): string {
  return `${e.limit ?? (e.is_error ? "El turno terminó con un error." : "Turno completado.")} · ${money(e.cost_usd)} · ${e.turns} turnos`;
}

export function Transcript({ sessionId, events }: { sessionId: string; events: SessionEvent[] }) {
  const delta = useLive((s) => s.deltas[sessionId]);
  const inbox = useLive((s) => s.inbox);
  const now = useNow(30_000);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [events.length, delta]);
  const pending = inbox.filter((i) => i.session_id === sessionId);
  return (
    <div className="transcript" role="log" aria-live="polite" aria-label="Conversación">
      {events.map((e, i) => {
        switch (e.type) {
          case "user":
            return <div key={i} className="msg msg-user">{e.text}</div>;
          case "assistant":
            return <div key={i} className="msg msg-agent">{e.text}</div>;
          case "tool":
            return (
              <details key={i} className="tool">
                <summary>Usó la herramienta {e.name}</summary>
                <pre className="code">{JSON.stringify(e.input, null, 2)}</pre>
              </details>
            );
          case "permission_resolved":
            return <div key={i} className="note">{e.allow ? "Permitiste" : "Denegaste"} «{e.tool}».</div>;
          case "result":
            return (
              <div key={i} className={`note${e.limit || e.is_error ? " note-warn" : ""}`}>
                {resultNote(e)}
              </div>
            );
          case "error":
            return <ErrorBox key={i} message={e.message ?? "Error"} />;
          default:
            return null;
        }
      })}
      {delta && <div className="msg msg-agent msg-live">{delta}</div>}
      {pending.map((p) => (
        <div key={p.id} className="panel pending">
          <Permission item={p} now={now} />
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

export interface ChatPanelProps {
  /** Session shown; null shows the empty state. */
  sid: string | null;
  /** Paragraph above the transcript. */
  intro?: ReactNode;
  /** Shown above the transcript, under the intro (e.g. the unsaved-changes notice). */
  banner?: ReactNode;
  /** Empty state while there is no session. */
  empty?: { title: string; hint: string };
  /** Sends one message. May create the session first (the normal chat does). Throw to show the error. */
  onSend: (text: string, ctx: { sid: string | null; ended: boolean }) => Promise<void>;
  /** Called when the session cannot be read back (the normal chat forgets it). */
  onMissing?: () => void;
  /** Renders the finish button when given. */
  onFinish?: () => void;
  finishLabel?: string;
  /** Disables writing (e.g. a finished test). */
  inputDisabled?: boolean;
  /** Maps a thrown value to text; defaults to the app-wide `errorMessage`. */
  describe?: (e: unknown) => string;
}

export function ChatPanel(props: ChatPanelProps) {
  const { sid, intro, banner, empty, onSend, onFinish, inputDisabled } = props;
  const describe = props.describe ?? errorMessage;
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const events = useLive((s) => (sid ? s.events[sid] : undefined)) ?? [];
  const info = useLive((s) => (sid ? s.sessions[sid] : undefined));
  const onMissing = useRef(props.onMissing);
  onMissing.current = props.onMissing;

  useEffect(() => {
    if (!sid) return;
    api<SessionInfo>(`/api/sessions/${sid}`)
      .then((s) => seedSessionEvents(sid, s.events ?? [], s))
      .catch(() => onMissing.current?.());
  }, [sid]);

  const ended = isEnded(info);
  const busy = isBusy(info);

  const send = async () => {
    const message = text.trim();
    if (!message || inputDisabled) return;
    setError(null);
    try {
      await onSend(message, { sid, ended });
      setText("");
    } catch (e) {
      setError(describe(e));
    }
  };

  const stop = () => sid && api(`/api/sessions/${sid}/interrupt`, { method: "POST" }).catch((e) => setError(describe(e)));

  return (
    <div className="chat">
      {intro}
      {banner}
      {sid ? (
        <Transcript sessionId={sid} events={events} />
      ) : (
        empty && <Empty title={empty.title}>{empty.hint}</Empty>
      )}
      {error && <ErrorBox message={error} />}
      {info && <p className="small muted">{statusLine(info)}</p>}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label className="field grow">
          <span className="sr-only">Mensaje</span>
          <textarea
            rows={2}
            value={text}
            placeholder="Escribe un mensaje…"
            disabled={inputDisabled}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
        </label>
        <div className="composer-actions">
          <button className="btn btn-primary" type="submit" disabled={busy || !text.trim() || inputDisabled}>
            Enviar
          </button>
          {busy && (
            <button className="btn" type="button" onClick={stop}>
              Detener
            </button>
          )}
          {sid && onFinish && (
            <button className="btn" type="button" onClick={onFinish}>
              {props.finishLabel ?? "Terminar chat"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
