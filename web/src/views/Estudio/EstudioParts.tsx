// Presentational pieces of the Estudio screen. They take plain props so they can be rendered statically.
import type { KeyboardEvent, ReactNode, Ref } from "react";
import { Pill } from "../../ui";
import { ArchivoResultante } from "./ArchivoResultante";
import { canSave, isDirty, statusLabel, type EditorState } from "./estudioState";
import { fileTextForPanel, isFileExact, nextTabIndex, tabIds, TABS, viewState } from "./estudioView";
import { MSG, PROBAR, scopeLabel } from "./mensajes";
import { testUnavailableReason } from "./probarModel";

export interface EstudioScreenProps {
  state: EditorState;
  agentId: string;
  tab: number;
  onTab: (index: number) => void;
  onRetry: () => void;
  onDiscard: () => void;
  /** Renders the button of the read-only banner only when provided (plugin agents). */
  onDuplicate?: () => void;
  onViewChanges?: () => void;
  onSave?: () => void;
  /** Renders the «Probar» button in the bottom bar only when provided. */
  onTest?: () => void;
  /** The Probar panel is open (aria-expanded of the button). */
  testOpen?: boolean;
  /** Lets the container return focus to the button when the panel closes. */
  testButtonRef?: Ref<HTMLButtonElement>;
  /** The Probar panel, rendered between the editor area and the bottom bar. */
  probar?: ReactNode;
  /** Banners and notices of the save flow (conflict, locked, alerts, saved notice), shown above the form. */
  avisos?: ReactNode;
  /** Content of each tab panel, rendered under its heading. Tabs of later tasks plug in here. */
  renderPanel?: (tab: number) => ReactNode;
  /** 1-based lines of the file to highlight in the right-hand panel. */
  changedLines?: ReadonlySet<number>;
}

export function EstudioScreen(props: EstudioScreenProps) {
  const { state } = props;
  const view = viewState(state);
  return (
    <section aria-labelledby="estudio-h" className="estudio">
      <Header {...props} view={view} />
      {view === "loading" && <Loading />}
      {view === "error" && (
        <div className="error-box" role="alert">
          <p>{state.message ?? MSG.genericError}</p>
          <button type="button" className="btn" onClick={props.onRetry}>
            {MSG.retry}
          </button>
        </div>
      )}
      {(view === "readonly" || view === "editing") && (
        <>
          {view === "readonly" && <ReadOnlyBanner state={state} onDuplicate={props.onDuplicate} />}
          {props.avisos}
          <div className="estudio-grid">
            <div className="estudio-form">
              <Tabs agentId={props.agentId} tab={props.tab} onTab={props.onTab} renderPanel={props.renderPanel} />
            </div>
            <ArchivoResultante text={fileTextForPanel(state)} changedLines={props.changedLines} approximate={!isFileExact(state)} />
          </div>
          {props.probar}
          <BottomBar {...props} />
        </>
      )}
    </section>
  );
}

function Header({ state, agentId, view }: EstudioScreenProps & { view: ReturnType<typeof viewState> }) {
  const doc = state.doc;
  return (
    <header className="view-head estudio-head">
      <div>
        <p>
          <a href={`#/resource/${agentId}`}>{MSG.backToCard}</a>
        </p>
        <h1 id="estudio-h">
          {MSG.studioTitle}
          {doc && <> · {doc.frontmatter.name}</>}
        </h1>
        {doc && (
          <p className="meta">
            <Pill tone="neutral">{scopeLabel(doc.scope)}</Pill> <span className="code-inline">{doc.display_path}</span>
          </p>
        )}
      </div>
      {(view === "editing" || view === "readonly") && (
        <p className="estudio-status" role="status" aria-label={MSG.statusRegion}>
          {statusLabel(state)}
        </p>
      )}
    </header>
  );
}

function Loading() {
  return (
    <div role="status" aria-busy="true">
      <p className="muted">{MSG.loading}</p>
      <div className="skeleton" />
    </div>
  );
}

function ReadOnlyBanner({ state, onDuplicate }: { state: EditorState; onDuplicate?: () => void }) {
  const reason = state.doc?.read_only_reason ?? state.message ?? MSG.saveDisabledReadOnly;
  return (
    <div className="panel estudio-readonly" role="note">
      <p>
        <strong>{MSG.statusReadOnly}.</strong> {reason}
      </p>
      {onDuplicate && (
        <button type="button" className="btn" onClick={onDuplicate}>
          {MSG.readOnlyPluginAction}
        </button>
      )}
    </div>
  );
}

function Tabs({
  agentId,
  tab,
  onTab,
  renderPanel,
}: Pick<EstudioScreenProps, "agentId" | "tab" | "onTab" | "renderPanel">) {
  const ids = tabIds(agentId);
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    const next = nextTabIndex(e.key, tab, TABS.length);
    e.preventDefault();
    onTab(next);
    document.getElementById(ids.tabs[next]!)?.focus();
  };
  return (
    <>
      <div className="tabs" role="tablist" aria-label={MSG.tabsLabel}>
        {TABS.map((t) => (
          <button
            key={t.index}
            type="button"
            role="tab"
            id={ids.tabs[t.index]}
            aria-selected={tab === t.index}
            aria-controls={ids.panels[t.index]}
            tabIndex={tab === t.index ? 0 : -1}
            className={`tab${tab === t.index ? " tab-on" : ""}`}
            onClick={() => onTab(t.index)}
            onKeyDown={onKeyDown}
          >
            {t.label}
          </button>
        ))}
      </div>
      {TABS.map((t) => (
        <div
          key={t.index}
          role="tabpanel"
          id={ids.panels[t.index]}
          aria-labelledby={ids.tabs[t.index]}
          tabIndex={0}
          hidden={tab !== t.index}
          className="panel estudio-panel"
        >
          <h2>{t.label}</h2>
          {tab === t.index && renderPanel?.(t.index)}
        </div>
      ))}
    </>
  );
}

interface GuardedProps {
  id: string;
  label: string;
  /** When set the button is disabled for this reason. */
  reason?: string;
  primary?: boolean;
  onClick?: () => void;
}

/** aria-disabled (not `disabled`) keeps the button focusable so its reason is reachable. */
export function GuardedButton({ id, label, reason, primary, onClick }: GuardedProps) {
  const disabled = reason !== undefined;
  return (
    <>
      <button
        type="button"
        className={`btn${primary ? " btn-primary" : ""}`}
        aria-disabled={disabled ? "true" : undefined}
        title={reason}
        aria-describedby={disabled ? id : undefined}
        onClick={disabled ? undefined : onClick}
      >
        {label}
      </button>
      {disabled && (
        <span id={id} className="sr-only">
          {reason}
        </span>
      )}
    </>
  );
}

function BottomBar({ state, onDiscard, onViewChanges, onSave, onTest, testOpen, testButtonRef }: EstudioScreenProps) {
  const dirty = isDirty(state);
  const save = canSave(state);
  const saving = state.phase === "guardando";
  const saveReason = !save.ok ? (save.reason ?? MSG.saveDisabledNotReady) : onSave ? undefined : MSG.saveUnavailable;
  const testReason = testUnavailableReason(state.phase) ?? undefined;
  const discardReason = saving ? MSG.saveDisabledSaving : dirty ? undefined : MSG.noChangesToDiscard;
  return (
    <div className="panel estudio-bar" role="group" aria-label={MSG.actionsLabel}>
      <div className="actions">
        {onTest && (
          <>
            <button
              ref={testButtonRef}
              type="button"
              className="btn"
              aria-expanded={testOpen ? "true" : "false"}
              aria-controls="probar-region"
              aria-disabled={testReason ? "true" : undefined}
              title={testReason}
              aria-describedby={testReason ? "estudio-reason-test" : undefined}
              onClick={testReason ? undefined : onTest}
            >
              {PROBAR.button}
            </button>
            {testReason && (
              <span id="estudio-reason-test" className="sr-only">
                {testReason}
              </span>
            )}
          </>
        )}
        {onViewChanges && (
          <GuardedButton
            id="estudio-reason-view"
            label={MSG.actionViewChanges}
            reason={dirty ? undefined : MSG.noChangesToReview}
            onClick={onViewChanges}
          />
        )}
        <GuardedButton id="estudio-reason-discard" label={MSG.actionDiscard} reason={discardReason} onClick={onDiscard} />
        <GuardedButton id="estudio-reason-save" label={MSG.actionSave} reason={saveReason} primary onClick={onSave} />
      </div>
      {saveReason && (
        <p className="small muted" aria-hidden="true">
          {saveReason}
        </p>
      )}
    </div>
  );
}
