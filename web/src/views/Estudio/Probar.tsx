// "Probar" panel of the Estudio: confirm card (no cost until confirmed), then a chat with the agent exactly as it is in
// the editor's draft. The panel never changes the draft and never writes files.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from "react";
import { api } from "../../api";
import { ChatPanel } from "../../ChatPanel";
import { useLive } from "../../live";
import { GuardedButton } from "./EstudioParts";
import { draftForRequest, isDirty, type EditorState } from "./estudioState";
import { startTestSession } from "./estudioApi";
import { describeError, probarCheckbox, probarCounter, probarLimits, PROBAR, testFinished } from "./mensajes";
import {
  LIMITS,
  canStart,
  capLabel,
  confirmationKey,
  costLabel,
  effectiveToolsPreview,
  modelLabel,
  normalizeLimits,
  promptLength,
  testUnavailableReason,
} from "./probarModel";
import {
  createProbarStore,
  runFinish,
  runLeave,
  runNewTest,
  runStart,
  type DraftSnapshot,
  type ProbarDeps,
  type ProbarState,
} from "./probarState";
import type { Catalog } from "./studioTypes";

export const PROBAR_REGION_ID = "probar-region";
export const PROBAR_HEADING_ID = "probar-h";

export type ProbarField = "prompt" | "budget" | "turns" | "confirmed";

export interface ProbarPanelProps {
  open: boolean;
  state: ProbarState;
  /** Model of the draft (null = inherit). */
  model: string | null;
  /** Effective tools preview of the draft. */
  tools: string[];
  /** The editor has unsaved changes. */
  dirty: boolean;
  /** Reason the editor cannot be tested right now (null = it can). */
  unavailable: string | null;
  /** Live cost of the running test. */
  cost: number | null;
  /** Rendered in step 2 (the chat). */
  conversation: ReactNode;
  onEdit: (field: ProbarField, value: string | boolean) => void;
  onStart: () => void;
  onClose: () => void;
  onFinish: () => void;
  onNewTest: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
}

function DirtyBanner() {
  return (
    <p className="note note-warn" role="note">
      {PROBAR.dirtyBanner}
    </p>
  );
}

function ConfirmCard(props: ProbarPanelProps) {
  const { state, tools } = props;
  const { form } = state;
  const starting = state.phase === "starting";
  const limits = normalizeLimits({ budget: form.budget, turns: form.turns });
  const verdict = canStart({ ...form, starting });
  const reason = props.unavailable ?? (verdict.ok ? undefined : verdict.reason);
  const cap = limits.budget === null ? "—" : capLabel(limits.budget);
  const count = promptLength(form.prompt);
  return (
    <div className="probar-card">
      <p className="muted small">{PROBAR.intro}</p>
      {props.dirty && <DirtyBanner />}
      <dl className="probar-facts">
        <div>
          <dt>{PROBAR.modelLabel}</dt>
          <dd>
            {modelLabel(props.model)}
            <small className="muted"> {PROBAR.modelNote}</small>
          </dd>
        </div>
        <div>
          <dt id="probar-tools-l">{PROBAR.toolsLabel}</dt>
          <dd>
            {tools.length > 0 ? (
              <ul aria-labelledby="probar-tools-l" className="probar-tools">
                {tools.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            ) : (
              <span>{PROBAR.toolsNone}</span>
            )}
            <small className="muted"> {PROBAR.toolsNote}</small>
          </dd>
        </div>
      </dl>
      <p>{PROBAR.permissionNote}</p>
      <label className="field block" htmlFor="probar-prompt">
        <span>{PROBAR.promptLabel}</span>
        <textarea
          id="probar-prompt"
          rows={4}
          value={form.prompt}
          aria-describedby="probar-prompt-count"
          aria-invalid={count > LIMITS.promptMax ? "true" : undefined}
          disabled={starting}
          onChange={(e) => props.onEdit("prompt", e.target.value)}
        />
        <span id="probar-prompt-count" className="small muted">
          {probarCounter(count, LIMITS.promptMax)}
        </span>
      </label>
      <div className="row">
        <label className="field" htmlFor="probar-budget">
          <span>{PROBAR.budgetLabel}</span>
          <input
            id="probar-budget"
            type="number"
            min={LIMITS.budget.min}
            max={LIMITS.budget.max}
            step={0.01}
            value={form.budget}
            aria-invalid={limits.errors.budget ? "true" : undefined}
            aria-describedby={limits.errors.budget ? "probar-budget-err" : undefined}
            disabled={starting}
            onChange={(e) => props.onEdit("budget", e.target.value)}
          />
          {limits.errors.budget && (
            <span id="probar-budget-err" className="small field-error">
              {limits.errors.budget}
            </span>
          )}
        </label>
        <label className="field" htmlFor="probar-turns">
          <span>{PROBAR.turnsLabel}</span>
          <input
            id="probar-turns"
            type="number"
            min={LIMITS.turns.min}
            max={LIMITS.turns.max}
            step={1}
            value={form.turns}
            aria-invalid={limits.errors.turns ? "true" : undefined}
            aria-describedby={limits.errors.turns ? "probar-turns-err" : undefined}
            disabled={starting}
            onChange={(e) => props.onEdit("turns", e.target.value)}
          />
          {limits.errors.turns && (
            <span id="probar-turns-err" className="small field-error">
              {limits.errors.turns}
            </span>
          )}
        </label>
      </div>
      <p className="small muted">
        {limits.ok && <>{probarLimits(cap, limits.turns as number)} </>}
        {PROBAR.limitsHelp}
      </p>
      <label className="check" htmlFor="probar-confirm">
        <input
          id="probar-confirm"
          type="checkbox"
          checked={form.confirmed}
          aria-required="true"
          disabled={starting}
          onChange={(e) => props.onEdit("confirmed", e.target.checked)}
        />{" "}
        <span>{probarCheckbox(cap)}</span>
      </label>
      {state.error && (
        <div className="error-box" role="alert">
          <p>{state.error.message}</p>
          {state.error.hint && <p className="small">{state.error.hint}</p>}
        </div>
      )}
      <div className="actions">
        <GuardedButton id="probar-reason-start" label={PROBAR.start} reason={reason} primary onClick={props.onStart} />
      </div>
      {reason && (
        <p className="small muted" aria-hidden="true">
          {reason}
        </p>
      )}
      {starting && (
        <p className="small" role="status">
          {PROBAR.starting}
        </p>
      )}
    </div>
  );
}

function Conversation(props: ProbarPanelProps) {
  const { state } = props;
  const closed = state.phase === "closed";
  const limits = state.limits;
  const cost = props.cost ?? 0;
  return (
    <div className="probar-conv">
      <p>
        <strong>{PROBAR.conversationLabel}</strong> · <span className="code-inline">{state.draftName}</span>
      </p>
      {state.draftDirty && <DirtyBanner />}
      <p className="small muted">
        {PROBAR.modelUsed}: {state.model ?? PROBAR.modelInherited}
      </p>
      {limits && <p className="small muted">{probarLimits(capLabel(limits.budget), limits.turns)}</p>}
      {state.tools.length > 0 && (
        <p className="small muted">
          {PROBAR.toolsLabel}: {state.tools.join(", ")}
        </p>
      )}
      <p className="small probar-cost" role="status" aria-live="polite">
        {closed ? testFinished(cost) : `${PROBAR.costLive}: ${costLabel(cost)}`}
      </p>
      {props.conversation}
      <div className="actions">
        {!closed && (
          <button type="button" className="btn" onClick={props.onFinish}>
            {PROBAR.finish}
          </button>
        )}
        <button type="button" className="btn" onClick={props.onNewTest}>
          {PROBAR.newTest}
        </button>
      </div>
    </div>
  );
}

/** Presentational panel (rendered statically in tests). Kept mounted but `hidden` when closed so a live test survives. */
export function ProbarPanel(props: ProbarPanelProps) {
  const inConversation = props.state.phase === "running" || props.state.phase === "closed";
  return (
    <section id={PROBAR_REGION_ID} role="region" aria-labelledby={PROBAR_HEADING_ID} hidden={!props.open} className="panel probar">
      <div className="probar-head">
        <h2 id={PROBAR_HEADING_ID} tabIndex={-1} ref={props.headingRef}>
          {PROBAR.heading}
        </h2>
        <button type="button" className="btn" onClick={props.onClose}>
          {PROBAR.closePanel}
        </button>
      </div>
      {inConversation ? <Conversation {...props} /> : <ConfirmCard {...props} />}
    </section>
  );
}

// ------------------------------------------------------------------ container

export interface ProbarProps {
  /** Route id of the agent: stable across a rename, so a rename does not end a running test. */
  id: string;
  editorState: EditorState;
  /** Live editor state (never a render snapshot). */
  getEditorState: () => EditorState;
  /** Current saved id of the agent (after a rename it differs from `id`). */
  currentAgentId: () => string;
  catalog: Catalog | null;
  open: boolean;
  onClose: () => void;
}

const closeSession = (sessionId: string) => api(`/api/sessions/${sessionId}/close`, { method: "POST" });

export function Probar({ id, editorState, getEditorState, currentAgentId, catalog, open, onClose }: ProbarProps) {
  const [store] = useState(() => createProbarStore());
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sid = state.sessionId;
  const info = useLive((s) => (sid ? s.sessions[sid] : undefined));

  // The start request always targets the agent's current id (a rename changes it while `id` stays).
  const deps: ProbarDeps = {
    startTestSession: (_agent, req) => startTestSession(currentAgentId(), req),
    closeSession,
  };
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const stableDeps = useRef<ProbarDeps>({
    startTestSession: (a, r) => depsRef.current.startTestSession(a, r),
    closeSession: (s) => depsRef.current.closeSession!(s),
  }).current;

  // Fresh confirm card whenever the panel is open and idle (first opening, or after the agent changed).
  useEffect(() => {
    if (open && state.phase === "idle") store.dispatch({ type: "open", agentId: id });
  }, [open, state.phase, id, store]);

  // Another agent: close a live test and reset.
  const lastId = useRef(id);
  useEffect(() => {
    if (lastId.current === id) return;
    lastId.current = id;
    void runLeave(store.dispatch, stableDeps, store.getState);
  }, [id, store, stableDeps]);

  // The Estudio unmounts: close a live test, ignoring failures.
  useEffect(
    () => () => {
      void runLeave(store.dispatch, stableDeps, store.getState);
    },
    [store, stableDeps],
  );

  // Keep the tick tied to what the card shows (model, tools, cap, turns), even while the panel is hidden.
  useEffect(() => {
    store.dispatch({ type: "key", key: confirmationKey(state.form, editorState.draft, catalog) });
  });

  // Reopening the panel asks for the confirmation again.
  useEffect(() => {
    if (open) store.dispatch({ type: "reopen" });
  }, [open, store]);

  // A finished session (turn limit, error, cancelled) closes the conversation.
  useEffect(() => {
    if (sid && info) store.dispatch({ type: "status", sessionId: sid, status: info.status });
  }, [sid, info, store]);

  // Opening moves focus to the heading.
  useEffect(() => {
    if (open) headingRef.current?.focus();
  }, [open]);

  const getDraft = useCallback((): DraftSnapshot | null => {
    const es = getEditorState();
    if (testUnavailableReason(es.phase)) return null;
    const draft = draftForRequest(es);
    return draft ? { draft, dirty: isDirty(es), catalog } : null;
  }, [getEditorState, catalog]);

  const draftFm = editorState.draft?.frontmatter;
  const send = useCallback(
    (text: string) => api(`/api/sessions/${state.sessionId}/message`, { method: "POST", body: { text } }).then(() => undefined),
    [state.sessionId],
  );

  return (
    <ProbarPanel
      open={open}
      state={state}
      model={draftFm?.model ?? null}
      tools={effectiveToolsPreview(catalog, draftFm?.tools ?? null)}
      dirty={isDirty(editorState)}
      unavailable={testUnavailableReason(editorState.phase)}
      cost={info ? info.cost_usd : null}
      headingRef={headingRef}
      conversation={
        sid ? <ChatPanel sid={sid} onSend={send} describe={describeError} inputDisabled={state.phase === "closed"} /> : null
      }
      onEdit={(field, value) => {
        if (field === "confirmed") store.dispatch({ type: "edit", field, value: value === true });
        else store.dispatch({ type: "edit", field, value: String(value) });
      }}
      onStart={() => void runStart(store.dispatch, stableDeps, store.getState, getDraft)}
      onClose={onClose}
      onFinish={() => void runFinish(store.dispatch, stableDeps, store.getState)}
      onNewTest={() => void runNewTest(store.dispatch, stableDeps, store.getState)}
    />
  );
}
