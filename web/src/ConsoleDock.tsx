import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { api, getToken } from "./api";
import type { Settings } from "./types";

type Kind = "shell" | "claude";
type Tab = { id: number; kind: Kind; title: string; run: number };

const MAX_TABS = 8;
const MIN_H = 180;

function savedHeight(): number {
  try {
    const v = Number(localStorage.getItem("dock-h"));
    return v >= MIN_H ? v : Math.round(window.innerHeight * 0.42);
  } catch {
    return Math.round(window.innerHeight * 0.42);
  }
}
const KIND_NAME: Record<Kind, string> = { shell: "PowerShell", claude: "Claude" };

/** One console process. Stays mounted while hidden, so its session survives tab and view changes. */
function Pane({ kind, run, shown, focusTick }: { kind: Kind; run: number; shown: boolean; focusTick: number }) {
  const host = useRef<HTMLDivElement>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const termRef = useRef<Terminal | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const term = new Terminal({
      cursorBlink: true,
      fontFamily: "ui-monospace, Consolas, 'Cascadia Mono', monospace",
      fontSize: 14,
      theme: { background: "#0f1626", foreground: "#e5e9f2" },
    });
    const fit = new FitAddon();
    fitRef.current = fit;
    termRef.current = term;
    term.loadAddon(fit);
    term.open(el);
    try { fit.fit(); } catch { /* hidden at mount */ }

    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${window.location.host}/ws/terminal?t=${encodeURIComponent(getToken() ?? "")}&kind=${kind}&cols=${term.cols}&rows=${term.rows}`;
    const ws = new WebSocket(url);
    const send = (m: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));
    ws.onmessage = (e) => term.write(typeof e.data === "string" ? e.data : "");
    ws.onclose = () => term.write("\r\n[Desconectado]\r\n");
    const sub = term.onData((data) => send({ type: "input", data }));
    const ro = new ResizeObserver(() => {
      if (el.offsetParent === null) return;
      try {
        fit.fit();
        send({ type: "resize", cols: term.cols, rows: term.rows });
      } catch { /* ignore */ }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      sub.dispose();
      ws.close();
      term.dispose();
    };
  }, [kind, run]);

  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => {
      try { fitRef.current?.fit(); } catch { /* ignore */ }
      termRef.current?.focus();
    }, 0);
    return () => clearTimeout(id);
  }, [shown, focusTick]);

  return <div ref={host} className="term-host" hidden={!shown} onMouseDown={() => termRef.current?.focus()} />;
}

/**
 * Console dock shared by every view. It lives outside the router; each tab is its own
 * process and keeps running while the dock is hidden or another view is open.
 */
export function ConsoleDock({ open, onHide }: { open: boolean; onHide: () => void }) {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState(0);
  const [root, setRoot] = useState("");
  const [height, setHeight] = useState(savedHeight);
  const [big, setBig] = useState(false);
  // Bumped after any click in the bar so the keyboard goes back to the terminal, not the button.
  const [focusTick, setFocusTick] = useState(0);
  const counter = useRef(0);
  const counts = useRef<Record<Kind, number>>({ shell: 0, claude: 0 });

  useEffect(() => {
    api<Settings>("/api/settings").then((s) => setRoot(s.project_dir)).catch(() => undefined);
  }, []);

  const shownHeight = big ? Math.round(window.innerHeight * 0.85) : height;
  useEffect(() => {
    document.documentElement.style.setProperty("--dock-h", open ? `${shownHeight}px` : "0px");
  }, [open, shownHeight]);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = height;
    let last = height;
    setBig(false);
    const move = (ev: PointerEvent) => {
      const h = Math.max(MIN_H, Math.min(window.innerHeight - 140, startH + (startY - ev.clientY)));
      last = h;
      setHeight(h);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      try { localStorage.setItem("dock-h", String(Math.round(last))); } catch { /* ignore */ }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const add = (kind: Kind) => {
    if (tabs.length >= MAX_TABS) return;
    counts.current[kind] += 1;
    counter.current += 1;
    const tab: Tab = { id: counter.current, kind, title: `${KIND_NAME[kind]} ${counts.current[kind]}`, run: 0 };
    setTabs((t) => [...t, tab]);
    setActive(tab.id);
  };

  // The first time the dock opens it starts one PowerShell tab (never Claude by itself).
  useEffect(() => {
    if (open && tabs.length === 0) add("shell");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = (id: number) => {
    const rest = tabs.filter((t) => t.id !== id);
    setTabs(rest);
    if (active === id) setActive(rest.at(-1)?.id ?? 0);
  };
  const restart = () => setTabs((t) => t.map((x) => (x.id === active ? { ...x, run: x.run + 1 } : x)));

  return (
    <aside className="dock" hidden={!open} aria-label="Consola" style={{ height: shownHeight }}>
      <div className="dock-grip" onPointerDown={startDrag} role="separator" aria-orientation="horizontal" aria-label="Arrastra para cambiar la altura" />
      <div className="dock-bar" onClick={() => setFocusTick((n) => n + 1)}>
        <div className="dock-tabs" role="tablist" aria-label="Consolas abiertas">
          {tabs.map((t) => (
            <span key={t.id} className={`dock-tab${t.id === active ? " on" : ""}`}>
              <button type="button" role="tab" aria-selected={t.id === active} className="dock-tab-name" onClick={() => setActive(t.id)}>
                {t.kind === "claude" ? "✦" : "›_"} {t.title}
              </button>
              <button type="button" className="dock-tab-x" aria-label={`Cerrar ${t.title}`} onClick={() => close(t.id)}>×</button>
            </span>
          ))}
        </div>
        <div className="dock-adds">
          <button type="button" className="dock-add" onClick={() => add("shell")} disabled={tabs.length >= MAX_TABS} title="Nueva consola de PowerShell">+ PowerShell</button>
          <button type="button" className="dock-add" onClick={() => add("claude")} disabled={tabs.length >= MAX_TABS} title="Nueva consola con Claude Code">+ Claude</button>
        </div>
        <span className="muted dock-root" title={root}>{root}</span>
        <button type="button" className="btn" onClick={() => setBig((b) => !b)}>{big ? "Reducir" : "Ampliar"}</button>
        <button type="button" className="btn" onClick={restart} disabled={tabs.length === 0}>Reiniciar</button>
        <button type="button" className="btn" onClick={onHide} aria-label="Ocultar consola">Ocultar ▾</button>
      </div>
      {tabs.map((t) => (
        <Pane key={t.id} kind={t.kind} run={t.run} shown={open && t.id === active} focusTick={focusTick} />
      ))}
      {tabs.length === 0 && <div className="term-host muted">No hay consolas abiertas. Usa + PowerShell o + Claude.</div>}
    </aside>
  );
}
