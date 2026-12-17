// Container of the Estudio screen: owns the store, loads the agent and guards leaving with unsaved changes.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  checkExternal,
  diffDraft,
  getAgent,
  getCatalog,
  getMemory,
  labelVersion,
  listSkills,
  listVersions,
  putMemory,
  revertVersion,
  saveAgent,
  validateDraft,
} from "./estudioApi";
import {
  currentValidation,
  draftForRequest,
  isDirty,
  isReadOnly,
  loadAgent,
  loadNewAfterConflict,
  runSave,
  runValidate,
  shouldWarnOnLeave,
} from "./estudioState";
import { createEditorStore } from "./estudioStore";
import { EstudioScreen } from "./EstudioParts";
import { replaceCurrentHash, setLeaveGuard } from "../../navGuard";
import { Avisos } from "./Avisos";
import { runUndo, type UndoConfirmation } from "./deshacer";
import {
  copyToClipboard,
  focusPolicy,
  hashAfterRename,
  isHashOf,
  needsOverwriteConfirmation,
  olderVersionId,
  rescuedDraftToText,
  runOverwriteSave,
  saveOutcome,
  type CopyResult,
  type Notice,
} from "./guardarModel";
import { RiesgoDialog } from "./RiesgoDialog";
import { toSaveConfirmation } from "./riesgosModel";
import { SobrescribirDialog } from "./SobrescribirDialog";
import { closedPanel, panelReduce } from "./diffPanelState";
import { compareTitle, describeError, MSG } from "./mensajes";
import { runRevert, type RevertConfirmation } from "./revertir";
import { Versiones } from "./Versiones";
import { formatAbsolute, revertTarget, VERSIONES_TAB } from "./versionesModel";
import { VerCambios } from "./VerCambios";
import { Herramientas } from "./Herramientas";
import { herramientasChangeToAction, herramientasKey } from "./herramientasModel";
import { Identidad } from "./Identidad";
import { Skills } from "./Skills";
import { SEARCH_DELAY_MS, SKILLS_TAB, describeSkillsError, sanitizeQuery, skillsChangeToAction, skillsKey } from "./skillsModel";
import { Instrucciones } from "./Instrucciones";
import { instruccionesChangeToAction, instruccionesKey, opensInFreeText } from "./instruccionesModel";
import { identidadChangeToAction, identidadKey } from "./identidadModel";
import type { Catalog, InstalledSkill, Risk, VersionMeta } from "./studioTypes";
import { useEditorStore } from "./useEditorStore";
import { useLive } from "../../live";
import { Memoria } from "./Memoria";
import { Probar } from "./Probar";
import {
  canRemove,
  confirmReduce,
  idleConfirm,
  initialMemoryFetch,
  MEMORIA_TAB,
  memoryFetchReduce,
  memoryKey,
  memoryStatusFor,
} from "./memoriaModel";
import { runRemoveLesson } from "./memoriaQuitar";
import { createCheckGuard, createDebouncer, EXTERNAL_CHECK_DELAY_MS, runExternalCheck, shouldCheckExternal } from "./externalCheck";

const deps = { getAgent, saveAgent, validateDraft };
const undoDeps = { listVersions, revertVersion, getAgent };
const revertDeps = { revertVersion, getAgent };
const memoriaDeps = { putMemory, getAgent };
const VALIDATE_DELAY_MS = 400;

export function Estudio({ id }: { id: string }) {
  const [store] = useState(() => createEditorStore());
  const state = useEditorStore(store);
  const [tab, setTab] = useState(0);
  // Free-text toggle of the Instrucciones tab, kept per agent id so switching tabs does not reset it.
  const [freeTextById, setFreeTextById] = useState<Record<string, boolean>>({});
  // The catalog is loaded once; a failure leaves it null and the Identidad tab falls back to free text.
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    getCatalog().then(
      (c) => {
        if (alive) setCatalog(c);
      },
      () => {
        if (alive) setCatalogFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  // Stale results are dropped by the store's request id, so no cleanup is needed here.
  // After a rename the store knows the new id while the route prop still has the old one.
  const load = useCallback(() => {
    void loadAgent(store.dispatch, deps, store.getState().agentId ?? id, store.getState);
  }, [store, id]);
  useEffect(() => {
    load();
  }, [load]);

  // Keep the right-hand file panel in step with the draft: validate after a short pause.
  const canValidate = state.phase === "listo" || state.phase === "solo-lectura";
  useEffect(() => {
    if (!canValidate) return;
    const t = window.setTimeout(() => {
      void runValidate(store.dispatch, deps, store.getState);
    }, VALIDATE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [store, canValidate, state.draftVersion]);

  // Leave guards. window.confirm is used only here (the in-app guard asked by the router), because the
  // browser offers no other blocking prompt. Switching tabs never touches the hash.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!shouldWarnOnLeave(store.getState())) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    setLeaveGuard(() => !shouldWarnOnLeave(store.getState()) || window.confirm(MSG.leaveWarning));
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      setLeaveGuard(null);
    };
  }, [store]);

  // "Ver cambios": local state, never the editor store. A response is dropped when the load generation moved on,
  // the panel was closed, or a newer request started.
  const [panel, dispatchPanel] = useReducer(panelReduce, closedPanel);
  const diffSeq = useRef(0);
  useEffect(
    () => () => {
      diffSeq.current++;
    },
    [],
  );
  // What the open panel compares with (a stored version, or the saved file when null), so Reintentar repeats it.
  const diffTarget = useRef<{ against: string; title: string } | null>(null);
  const runDiff = useCallback(
    (target: { against: string; title: string } | null) => {
    const draft = draftForRequest(store.getState());
    if (!draft) return;
    const currentId = store.getState().agentId ?? id;
    const generation = store.getState().requestId;
    const seq = ++diffSeq.current;
    diffTarget.current = target;
    dispatchPanel(target ? { type: "start", title: target.title, intro: MSG.compareIntro } : { type: "start" });
    const live = () => seq === diffSeq.current && store.getState().requestId === generation;
    diffDraft(currentId, draft, target?.against).then(
      (diff) => {
        if (live()) dispatchPanel({ type: "ok", diff });
      },
      (e: unknown) => {
        if (live()) dispatchPanel({ type: "error", message: describeError(e) });
      },
    );
    },
    [store, id],
  );
  const viewChanges = useCallback(() => runDiff(null), [runDiff]);
  const retryDiff = useCallback(() => runDiff(diffTarget.current), [runDiff]);
  const closePanel = useCallback(() => {
    diffSeq.current++;
    dispatchPanel({ type: "close" });
  }, []);

  // ---------- Versiones tab (U9) ----------
  // The list lives here, not in the editor store. A response is dropped when a newer request started
  // (seq) or the editor moved to another agent.
  const [versionsState, setVersionsState] = useState<{
    agentId: string;
    list: VersionMeta[] | null;
    status: "loading" | "ready" | "error";
    message?: string;
  }>({ agentId: "", list: null, status: "loading" });
  // ONE counter, bumped after any successful write or reload: the Versiones and Memoria fetch effects depend on it.
  const [dataRevision, setDataRevision] = useState(0);
  const [versionsRetry, setVersionsRetry] = useState(0);
  const versionsSeq = useRef(0);
  const versionsAgent = state.agentId ?? id;
  const versionsVisible =
    tab === VERSIONES_TAB && state.agentId !== null && state.phase !== "cargando" && state.phase !== "error";
  useEffect(() => {
    if (!versionsVisible) return;
    const target = versionsAgent;
    const seq = ++versionsSeq.current;
    setVersionsState((v) =>
      v.agentId === target && v.list ? { ...v, status: "ready" } : { agentId: target, list: null, status: "loading" },
    );
    const live = () => seq === versionsSeq.current && (store.getState().agentId ?? id) === target;
    listVersions(target).then(
      (list) => {
        if (live()) setVersionsState({ agentId: target, list, status: "ready" });
      },
      (e: unknown) => {
        if (live()) setVersionsState({ agentId: target, list: null, status: "error", message: describeError(e) });
      },
    );
  }, [store, id, versionsVisible, versionsAgent, dataRevision, versionsRetry, state.lastSaved]);
  useEffect(
    () => () => {
      versionsSeq.current++;
    },
    [],
  );
  const shownVersions = versionsState.agentId === versionsAgent ? versionsState : null;

  // ---------- Skills tab (K2) ----------
  // Two lists kept here, keyed by agent: the empty-query list (lookup of the assigned names) and the current search.
  // Each fetch has its own monotonically increasing sequence; a late response for an older request or agent is dropped.
  type SkillsList = { agentId: string; list: InstalledSkill[] | null; status: "loading" | "ready" | "error"; message?: string };
  const [skillsAll, setSkillsAll] = useState<SkillsList>({ agentId: "", list: null, status: "loading" });
  const [skillsSearch, setSkillsSearch] = useState<SkillsList & { q: string }>({ agentId: "", q: "", list: null, status: "loading" });
  const [skillsRaw, setSkillsRaw] = useState("");
  const [skillsQuery, setSkillsQuery] = useState("");
  const [skillsRetry, setSkillsRetry] = useState(0);
  const skillsAllSeq = useRef(0);
  const skillsSearchSeq = useRef(0);
  const skillsVisible =
    tab === SKILLS_TAB && state.agentId !== null && state.phase !== "cargando" && state.phase !== "error";
  useEffect(() => {
    setSkillsRaw("");
    setSkillsQuery("");
  }, [versionsAgent]);
  useEffect(() => {
    const t = window.setTimeout(() => setSkillsQuery(sanitizeQuery(skillsRaw)), SEARCH_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [skillsRaw]);
  useEffect(() => {
    if (!skillsVisible) return;
    const target = versionsAgent;
    const seq = ++skillsAllSeq.current;
    setSkillsAll((v) => (v.agentId === target && v.list ? { ...v, status: "loading" } : { agentId: target, list: null, status: "loading" }));
    const live = () => seq === skillsAllSeq.current && (store.getState().agentId ?? id) === target;
    listSkills("").then(
      (list) => {
        if (live()) setSkillsAll({ agentId: target, list, status: "ready" });
      },
      (e: unknown) => {
        if (live()) setSkillsAll({ agentId: target, list: null, status: "error", message: describeSkillsError(e) });
      },
    );
  }, [store, id, skillsVisible, versionsAgent, dataRevision, skillsRetry]);
  useEffect(() => {
    // Any change of query, agent or visibility supersedes an in-flight search.
    const seq = ++skillsSearchSeq.current;
    if (!skillsVisible || skillsQuery === "") return;
    const target = versionsAgent;
    const q = skillsQuery;
    setSkillsSearch((v) => ({ agentId: target, q, list: v.agentId === target ? v.list : null, status: "loading" }));
    const live = () => seq === skillsSearchSeq.current && (store.getState().agentId ?? id) === target;
    listSkills(q).then(
      (list) => {
        if (live()) setSkillsSearch({ agentId: target, q, list, status: "ready" });
      },
      (e: unknown) => {
        if (live()) setSkillsSearch((v) => ({ agentId: target, q, list: v.agentId === target ? v.list : null, status: "error", message: describeSkillsError(e) }));
      },
    );
  }, [store, id, skillsVisible, versionsAgent, skillsQuery, dataRevision, skillsRetry]);
  useEffect(
    () => () => {
      skillsAllSeq.current++;
      skillsSearchSeq.current++;
    },
    [],
  );
  const allShown = skillsAll.agentId === versionsAgent ? skillsAll : null;
  const searchShown = skillsSearch.agentId === versionsAgent ? skillsSearch : null;
  const skillsView =
    skillsQuery === ""
      ? { results: allShown?.list ?? null, status: allShown?.status ?? "loading", message: allShown?.message }
      : {
          results: searchShown?.list ?? allShown?.list ?? null,
          status: searchShown && searchShown.q === skillsQuery ? searchShown.status : ("loading" as const),
          message: searchShown?.message,
        };

  // ---------- Memoria tab (U10) ----------
  // Same pattern as Versiones: kept here, keyed by agent; a late response for another agent or a superseded request is dropped.
  // The pure reducer (memoriaModel) drops answers of superseded requests and keeps the old list as "refreshing".
  const [memoryState, dispatchMemory] = useReducer(memoryFetchReduce, initialMemoryFetch);
  const [memoryRetry, setMemoryRetry] = useState(0);
  const memorySeq = useRef(0);
  const memoryVisible =
    tab === MEMORIA_TAB && state.agentId !== null && state.phase !== "cargando" && state.phase !== "error";
  // Anything that can make the stored list out of date: a write, a reload, a retry.
  const memKey = memoryKey(dataRevision, state.baseHash ?? "", state.lastSaved?.versionId ?? "", memoryRetry);
  useEffect(() => {
    if (!memoryVisible) return;
    const target = versionsAgent;
    const seq = ++memorySeq.current;
    dispatchMemory({ type: "start", agentId: target, key: memKey, seq });
    getMemory(target).then(
      (memory) => dispatchMemory({ type: "ok", agentId: target, seq, memory }),
      (e: unknown) => dispatchMemory({ type: "error", agentId: target, seq, message: describeError(e) }),
    );
  }, [memoryVisible, versionsAgent, memKey]);
  const shownMemory = memoryState.agentId === versionsAgent ? memoryState : null;
  // "refreshing" from the moment the key moves, even before the refetch starts: removals are gated on it.
  const memoryStatus = memoryStatusFor(memoryState, versionsAgent, memKey);
  const [confirm, dispatchConfirm] = useReducer(confirmReduce, idleConfirm);
  const [memoryMessage, setMemoryMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // A new agent or a fresh list closes any open confirmation (cancel never touches a removal in flight).
  useEffect(() => {
    dispatchConfirm({ type: "reset" });
    setMemoryMessage(null);
  }, [versionsAgent]);
  useEffect(() => {
    dispatchConfirm({ type: "cancel" });
  }, [memoryState.memory]);

  // ---------- live events (U10) ----------
  // An event never raises the banner by itself: it schedules one check against the server (see externalCheck.ts).
  const agentEvents = useLive((s) => s.agentEvents);
  const seenSeq = useRef(agentEvents.seq);
  const checkGuard = useMemo(() => createCheckGuard(), []);
  const debouncer = useMemo(
    () =>
      createDebouncer(EXTERNAL_CHECK_DELAY_MS, {
        set: (fn, ms) => window.setTimeout(fn, ms),
        clear: (h) => window.clearTimeout(h),
      }),
    [],
  );
  useEffect(() => () => debouncer.cancel(), [debouncer]);
  useEffect(() => {
    debouncer.cancel();
  }, [state.agentId, debouncer]);
  useEffect(() => {
    if (agentEvents.seq === seenSeq.current) return;
    seenSeq.current = agentEvents.seq;
    if (!shouldCheckExternal(agentEvents.last, store.getState())) return;
    debouncer.trigger(() => {
      void runExternalCheck(store.getState, {
        checkExternal,
        dispatch: store.dispatch,
        isBusy: () => undoBusyRef.current,
        guard: checkGuard,
      });
    });
  }, [agentEvents, store, debouncer, checkGuard]);

  // ---------- save flow (U8) ----------
  const [notice, setNotice] = useState<Notice | null>(null);
  const [invalidAttempt, setInvalidAttempt] = useState<number | null>(null);
  const [copyStatus, setCopyStatus] = useState<CopyResult | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const undoBusyRef = useRef(false);
  // One RiesgoDialog serves both the save (risks in the store) and the undo (risks kept here).
  const [riskOpen, setRiskOpen] = useState(false);
  const [undoRisks, setUndoRisks] = useState<Risk[] | null>(null);
  const [overwriteOpen, setOverwriteOpen] = useState(false);
  const conflictRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The id shown in the address bar. A rename replaces it in place (no remount, no data loss).
  const urlId = useRef(id);
  const adoptRename = useCallback((newId: string) => {
    if (!mounted.current || !isHashOf(window.location.hash, urlId.current)) return;
    const hash = hashAfterRename(urlId.current, newId);
    if (!hash) return;
    replaceCurrentHash(hash, { replaceHash: (h) => window.history.replaceState(null, "", h) });
    urlId.current = newId;
  }, []);

  // A conflict is the only banner that takes focus: the owner has to decide.
  useEffect(() => {
    if (focusPolicy(state.phase) === "alert") conflictRef.current?.focus();
  }, [state.phase]);

  const save = useCallback(
    async (confirmedRisks: string[] = [], typedName?: string, rebase = false) => {
      const before = store.getState();
      const result = rebase
        ? await runOverwriteSave(store.dispatch, deps, store.getState, confirmedRisks, typedName)
        : await runSave(store.dispatch, deps, store.getState, confirmedRisks, typedName);
      if (!mounted.current) return;
      const after = store.getState();
      const outcome = saveOutcome(result, before, after);
      if (outcome === "risks") {
        setUndoRisks(null);
        setRiskOpen(true);
      } else if (outcome === "invalid") {
        setInvalidAttempt(after.draftVersion);
      } else if (outcome === "unchanged") {
        setInvalidAttempt(null);
        setNotice({ kind: "unchanged", version: after.draftVersion });
      } else if (outcome === "saved" && after.lastSaved) {
        const { versionId, agentId: savedId } = after.lastSaved;
        setInvalidAttempt(null);
        setCopyStatus(null);
        setNotice({ kind: "saved", version: after.draftVersion, versionId, olderId: undefined });
        adoptRename(savedId);
        // Deshacer is offered only when there is an older version to go back to.
        const known = (olderId: string | null) =>
          setNotice((n) => (n && n.kind === "saved" && n.versionId === versionId ? { ...n, olderId } : n));
        listVersions(savedId).then(
          (list) => mounted.current && known(olderVersionId(list, versionId)),
          () => mounted.current && known(null),
        );
      }
    },
    [store, adoptRename],
  );

  const undo = useCallback(
    async (confirmation?: UndoConfirmation) => {
      if (undoBusyRef.current) return;
      undoBusyRef.current = true;
      setUndoBusy(true);
      try {
        const r = await runUndo(store.dispatch, undoDeps, store.getState, confirmation);
        if (!mounted.current) return;
        const version = store.getState().draftVersion;
        if (r.status === "done") {
          adoptRename(r.agentId);
          setDataRevision((n) => n + 1);
          if (r.reloaded) setNotice({ kind: "undone", version });
        } else if (r.status === "risks") {
          setRevertPending(null);
          setUndoRisks(r.risks);
          setRiskOpen(true);
        } else if (r.status === "conflict") {
          setNotice({ kind: "undo-error", version, text: MSG.undoConflict });
        } else if (r.status === "none") {
          setNotice({ kind: "undo-error", version, text: MSG.undoNone });
        } else if (r.status === "error") {
          setNotice({ kind: "undo-error", version, text: r.message });
        }
      } finally {
        undoBusyRef.current = false;
        if (mounted.current) setUndoBusy(false);
      }
    },
    [store, adoptRename],
  );

  const [revertPending, setRevertPending] = useState<{ versionId: string; risks: Risk[] } | null>(null);
  const revert = useCallback(
    async (versionId: string, confirmation?: RevertConfirmation) => {
      if (undoBusyRef.current) return;
      const s = store.getState();
      const list = versionsState.list ?? [];
      if (!revertTarget(list, versionId, s.baseHash ?? "", isDirty(s), isReadOnly(s)).ok) return;
      undoBusyRef.current = true;
      setUndoBusy(true);
      try {
        const r = await runRevert(store.dispatch, revertDeps, store.getState, versionId, confirmation);
        if (!mounted.current) return;
        const version = store.getState().draftVersion;
        if (r.status === "done") {
          adoptRename(r.agentId);
          setDataRevision((n) => n + 1);
          if (r.reloaded) setNotice({ kind: "restored", version });
        } else if (r.status === "risks") {
          setUndoRisks(null);
          setRevertPending({ versionId, risks: r.risks });
          setRiskOpen(true);
        } else if (r.status === "conflict") {
          setNotice({ kind: "revert-error", version, text: MSG.revertConflict });
        } else if (r.status === "error") {
          setNotice({ kind: "revert-error", version, text: r.message });
        }
      } finally {
        undoBusyRef.current = false;
        if (mounted.current) setUndoBusy(false);
      }
    },
    [store, adoptRename, versionsState.list],
  );
  const compareVersion = useCallback(
    (versionId: string) => {
      const v = versionsState.list?.find((x) => x.id === versionId);
      if (v) runDiff({ against: v.id, title: compareTitle(formatAbsolute(v.at)) });
    },
    [runDiff, versionsState.list],
  );
  const labelOf = useCallback(
    async (versionId: string, label: string | null): Promise<string | null> => {
      const target = store.getState().agentId ?? id;
      try {
        await labelVersion(target, versionId, label);
      } catch (e) {
        return describeError(e);
      }
      if (mounted.current) setDataRevision((n) => n + 1);
      return null;
    },
    [store, id],
  );

  const loadNew = () => {
    setCopyStatus(null);
    void loadNewAfterConflict(store.dispatch, deps, store.getState().agentId ?? id, store.getState).then(() => {
      if (mounted.current) setDataRevision((n) => n + 1);
    });
  };
  const confirmRemoval = async () => {
    const mem = shownMemory?.memory;
    if (confirm.kind !== "confirm" || !mem || undoBusyRef.current || memoryStatus !== "ready") return;
    if (mem.lessons[confirm.index]?.id !== confirm.id) {
      dispatchConfirm({ type: "reset" });
      return;
    }
    undoBusyRef.current = true;
    setUndoBusy(true);
    dispatchConfirm({ type: "start" });
    setMemoryMessage(null);
    try {
      const r = await runRemoveLesson(
        store.dispatch,
        memoriaDeps,
        store.getState,
        mem,
        confirm.index,
        false,
        memoryStatus,
      );
      if (!mounted.current) return;
      if (r.status === "done") {
        setDataRevision((n) => n + 1);
        setMemoryMessage({ kind: "ok", text: MSG.memoriaRemoved });
      } else if (r.status === "refresh") {
        // The list was out of date, not the file: say so and refetch.
        setMemoryMessage({ kind: "error", text: MSG.memoriaRetryLater });
        setDataRevision((n) => n + 1);
      } else if (r.status === "conflict") {
        setMemoryMessage({ kind: "error", text: MSG.memoriaConflict });
      } else if (r.status === "error") {
        setMemoryMessage({ kind: "error", text: r.message });
      }
    } finally {
      undoBusyRef.current = false;
      if (mounted.current) {
        setUndoBusy(false);
        dispatchConfirm({ type: "finish" });
      }
    }
  };
  const keepMine = () => {
    // Only asks the question: the store stays in conflict until the owner confirms.
    if (!needsOverwriteConfirmation(store.getState())) return;
    setOverwriteOpen(true);
  };
  const copyRescued = async (index: number) => {
    const draft = store.getState().rescuedDrafts[index];
    if (!draft) return;
    const clip = typeof navigator === "undefined" ? undefined : navigator.clipboard;
    setCopyStatus(await copyToClipboard(rescuedDraftToText(draft), clip));
  };

  // ---------- Probar panel (P3) ----------
  // The panel (and a live test inside it) stays mounted while hidden; closing returns focus to the bar button.
  const [probarOpen, setProbarOpen] = useState(false);
  const testButtonRef = useRef<HTMLButtonElement>(null);
  const closeProbar = useCallback(() => {
    setProbarOpen(false);
    testButtonRef.current?.focus();
  }, []);
  const currentAgentId = useCallback(() => store.getState().agentId ?? id, [store, id]);

  const riskList = revertPending?.risks ?? undoRisks ?? state.pendingRisks ?? [];
  const avisos = (
    <Avisos
      state={state}
      notice={notice}
      invalidAttempt={invalidAttempt}
      copyStatus={copyStatus}
      undoBusy={undoBusy}
      conflictRef={conflictRef}
      onLoadNew={loadNew}
      onViewDiff={viewChanges}
      onKeepMine={keepMine}
      onRetryLocked={() => {
        store.dispatch({ type: "retry-locked" });
        void save();
      }}
      onDismissAlert={() => {
        store.dispatch({ type: "message/clear" });
        setInvalidAttempt(null);
      }}
      onDismissExternal={() => store.dispatch({ type: "external/dismiss" })}
      onUndo={() => void undo()}
      onDismissNotice={() => setNotice(null)}
      onCopy={(i) => void copyRescued(i)}
      onDismissRescued={() => {
        store.dispatch({ type: "conflict/dismiss-rescued" });
        setCopyStatus(null);
      }}
    />
  );

  return (
    <>
    <EstudioScreen
      state={state}
      agentId={state.agentId ?? id}
      avisos={avisos}
      onSave={() => void save()}
      tab={tab}
      onTab={setTab}
      onRetry={load}
      onDiscard={() => store.dispatch({ type: "discard" })}
      onViewChanges={viewChanges}
      onTest={() => (probarOpen ? closeProbar() : setProbarOpen(true))}
      testOpen={probarOpen}
      testButtonRef={testButtonRef}
      probar={
        <Probar
          id={id}
          editorState={state}
          getEditorState={store.getState}
          currentAgentId={currentAgentId}
          catalog={catalog}
          open={probarOpen}
          onClose={closeProbar}
        />
      }
      renderPanel={(index) => {
        if (index === 0) {
          return (
            <Identidad
              key={identidadKey(id)}
              draft={state.draft?.frontmatter ?? {}}
              originalName={state.original?.frontmatter?.name}
              catalog={catalog}
              catalogFailed={catalogFailed}
              readOnly={isReadOnly(state)}
              validation={currentValidation(state)}
              onChange={(key, value) => store.dispatch(identidadChangeToAction(key, value))}
            />
          );
        }
        if (index === 1) {
          const originalBody = state.original?.body ?? "";
          return (
            <Instrucciones
              key={instruccionesKey(id)}
              body={state.draft?.body ?? ""}
              originalBody={originalBody}
              readOnly={isReadOnly(state)}
              freeText={freeTextById[id] ?? opensInFreeText(originalBody)}
              onFreeTextChange={(free) => setFreeTextById((m) => ({ ...m, [id]: free }))}
              onChange={(body) => store.dispatch(instruccionesChangeToAction(body))}
            />
          );
        }
        if (index === 2) {
          return (
            <Herramientas
              key={herramientasKey(id)}
              tools={state.draft?.frontmatter?.tools ?? null}
              originalTools={state.original?.frontmatter?.tools ?? null}
              catalog={catalog}
              readOnly={isReadOnly(state)}
              extraKeys={state.original?.frontmatter?.extra_keys ?? []}
              onChange={(tools) => store.dispatch(herramientasChangeToAction(tools))}
            />
          );
        }
        if (index === SKILLS_TAB) {
          return (
            <Skills
              key={skillsKey(versionsAgent)}
              skills={state.draft?.frontmatter?.skills ?? []}
              originalSkills={state.original?.frontmatter?.skills ?? []}
              installed={allShown?.list ?? null}
              results={skillsView.results}
              status={skillsView.status}
              {...(skillsView.message === undefined ? {} : { errorMessage: skillsView.message })}
              query={skillsRaw}
              readOnly={isReadOnly(state)}
              onChange={(skills) => store.dispatch(skillsChangeToAction(skills))}
              onQuery={setSkillsRaw}
              onRetry={() => setSkillsRetry((n) => n + 1)}
            />
          );
        }
        if (index === VERSIONES_TAB) {
          return (
            <Versiones
              key={"versiones:" + versionsAgent}
              versions={shownVersions?.list ?? null}
              status={shownVersions?.status ?? "loading"}
              {...(shownVersions?.message === undefined ? {} : { errorMessage: shownVersions.message })}
              currentHash={state.baseHash ?? ""}
              isDirty={isDirty(state)}
              readOnly={isReadOnly(state)}
              onCompare={compareVersion}
              onRevert={(versionId) => void revert(versionId)}
              onLabel={labelOf}
              onRetry={() => setVersionsRetry((n) => n + 1)}
            />
          );
        }
        if (index === MEMORIA_TAB) {
          return (
            <Memoria
              key={"memoria:" + versionsAgent}
              status={memoryStatus}
              memory={shownMemory?.memory ?? null}
              {...(shownMemory?.message === undefined ? {} : { errorMessage: shownMemory.message })}
              canRemove={canRemove(state, undoBusy, memoryStatus)}
              confirm={confirm}
              message={memoryMessage}
              onAsk={(i, lessonId) => {
                setMemoryMessage(null);
                dispatchConfirm({ type: "ask", index: i, id: lessonId });
              }}
              onCancel={() => dispatchConfirm({ type: "cancel" })}
              onConfirm={confirmRemoval}
              onRetry={() => setMemoryRetry((n) => n + 1)}
              onDismissMessage={() => setMemoryMessage(null)}
            />
          );
        }
        return null;
      }}
    />
    <VerCambios panel={panel} onRetry={retryDiff} onClose={closePanel} />
    <SobrescribirDialog
      open={overwriteOpen}
      onCancel={() => setOverwriteOpen(false)}
      onConfirm={() => {
        setOverwriteOpen(false);
        // Rebases onto the external hash and saves in one step (the rebase is dispatched right before runSave reads the state).
        void save([], undefined, true);
      }}
    />
    <RiesgoDialog
      open={riskOpen}
      agentName={state.original?.frontmatter?.name ?? ""}
      risks={riskList}
      onCancel={() => {
        // Closing never touches the draft; the dialog is unmounted so a later opening starts fresh.
        setRiskOpen(false);
        if (revertPending) setRevertPending(null);
        else if (undoRisks) setUndoRisks(null);
        else store.dispatch({ type: "risks/cancel" });
      }}
      onConfirm={(payload) => {
        const c = toSaveConfirmation(payload);
        setRiskOpen(false);
        if (revertPending) {
          const pending = revertPending;
          setRevertPending(null);
          void revert(pending.versionId, {
            confirmedRisks: c.confirmed_risks,
            ...(c.typed_name === undefined ? {} : { typedName: c.typed_name }),
          });
        } else if (undoRisks) {
          setUndoRisks(null);
          void undo({ confirmedRisks: c.confirmed_risks, ...(c.typed_name === undefined ? {} : { typedName: c.typed_name }) });
        } else {
          void save(c.confirmed_risks, c.typed_name);
        }
      }}
    />
    </>
  );
}
