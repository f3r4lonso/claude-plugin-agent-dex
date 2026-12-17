// Shared modal shell of the Estudio (Ver cambios and risk confirmation).
// DOM glue only: every decision comes from dialogModel.ts.
import { useEffect, useId, useRef, type ReactNode } from "react";
import {
  backdropDecision,
  FOCUSABLE_SELECTOR,
  HIDDEN_ANCESTOR_SELECTOR,
  keyDecision,
  restoreTarget,
  type DialogKind,
} from "./dialogModel";

export interface DialogProps {
  open: boolean;
  title: string;
  description: string;
  kind: DialogKind;
  /** Called on Esc, and on backdrop click only when backdropDecision allows it. Never confirms anything. */
  onClose: () => void;
  children: ReactNode;
}

export function Dialog({ open, title, description, kind, onClose, children }: DialogProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const descId = `${uid}-desc`;
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const box = boxRef.current;
    if (!box) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = box.querySelector<HTMLElement>("[data-autofocus]");
    (first ?? document.getElementById(titleId) ?? box).focus();

    let composing = false;
    const onStart = () => {
      composing = true;
    };
    const onEnd = () => {
      composing = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => !el.closest(HIDDEN_ANCESTOR_SELECTOR),
      );
      const d = keyDecision({
        key: e.key,
        shiftKey: e.shiftKey,
        isComposing: e.isComposing || composing,
        keyCode: e.keyCode,
        focusIndex: items.indexOf(document.activeElement as HTMLElement),
        focusCount: items.length,
        escapeCloses: true,
      });
      if (d.preventDefault) e.preventDefault();
      if (d.action === "close") closeRef.current();
      else if (d.action === "focus") (d.index === undefined || d.index < 0 ? box : items[d.index]!).focus();
    };
    document.addEventListener("compositionstart", onStart, true);
    document.addEventListener("compositionend", onEnd, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("compositionstart", onStart, true);
      document.removeEventListener("compositionend", onEnd, true);
      document.removeEventListener("keydown", onKeyDown);
      // The trigger may have unmounted meanwhile: fall back to the page body.
      restoreTarget(previous, document.body).focus();
    };
  }, [open, titleId]);

  if (!open) return null;
  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && backdropDecision({ kind }) === "close") closeRef.current();
      }}
    >
      <div
        ref={boxRef}
        className="dialog dialog-box"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
      >
        <h2 id={titleId} tabIndex={-1}>
          {title}
        </h2>
        <p id={descId} className="muted">
          {description}
        </p>
        {children}
      </div>
    </div>
  );
}
