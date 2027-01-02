import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { holdCursor } from "./holdCursor";
import { Icon, type IconName } from "./Icon";
import { shortPath } from "./shortPath";
import { t, tWith } from "../language";

/** What a message or a notification is about. */
const KINDS = {
  err: ["error", "--err"],
  warn: ["warning", "--warn"],
  /** A connection dropped, is coming back, is back. */
  lost: ["disconnected", "--warn"],
  back: ["working", "--warn"],
  on: ["connected", "--ok"],
  ok: ["success", "--ok"],
  info: ["info", "--link"],
  work: ["working", "--link"],
} as const satisfies Record<string, [IconName, string]>;

export type MessageKind = keyof typeof KINDS;
export const kindOf = (k: MessageKind): readonly [IconName, string] => KINDS[k];

export interface Message {
  kind: MessageKind;
  text: ReactNode;
  /** After the text: a button or a bar. */
  extra?: ReactNode;
  /** What to do about it, as a button after the text. */
  action?: Action;
  /** On a phone it stays until it's closed, also when it's only information. */
  stays?: boolean;
  /** Which one it is, when its text changes while it's shown: closed on a phone, it stays closed. */
  id?: string;
}

export interface Action { label: string; run: () => void; icon?: IconName }

const RANK: Partial<Record<MessageKind, number>> = { err: 0, warn: 1, lost: 1, back: 1 };
/** Problems first. */
export const byRank = (a: { kind: MessageKind }, b: { kind: MessageKind }) => (RANK[a.kind] ?? 2) - (RANK[b.kind] ?? 2);

/** A message, or nothing when there is no text. */
export const message = (kind: MessageKind, text: ReactNode, extra?: ReactNode): Message | null => (text ? { kind, text, extra } : null);
/** Errors, each said once and without "Error:" (Jakub, 19 Dec 22:08). */
export const errors = (...texts: string[]): Message[] => [...new Set(texts.filter(Boolean))].map((text) => ({ kind: "err", text }));

/** How far an arrow moves the messages. */
const STEP = 0.8;

/**
 * The bar under a screen. Each message has its own frame, problems first. When they don't fit only the messages scroll,
 * with the arrows, the wheel or by dragging; what leads them and the buttons stay put (Jakub, 22 Dec: "always keep the
 * navigation buttons"). With nothing to show the bar is empty but stays (DUB-212).
 */
export function StatusBar({ messages = [], lead, children }: { messages?: (Message | false | null | undefined)[]; lead?: ReactNode; children?: ReactNode }) {
  const shown = messages.filter((m) => !!m).sort(byRank);
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState<"start" | "mid" | "end" | undefined>();
  const was = useRef(more);
  const look = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const room = el.scrollWidth - el.clientWidth;
    const now = room < 2 ? undefined : el.scrollLeft < 2 ? "start" : el.scrollLeft > room - 2 ? "end" : "mid";
    // Only a change is set: Record draws this every frame, and React counts each set after a draw (DUB-137).
    if (now !== was.current) setMore((was.current = now));
  }, []);
  useEffect(look);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Not passive, so the page doesn't take the wheel too.
    const wheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    size?.observe(el);
    return () => { el.removeEventListener("wheel", wheel); size?.disconnect(); };
  }, [look]);
  const drag = useRef<{ x: number; from: number } | null>(null);
  const press = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !more || (e.target as HTMLElement).closest("button, a")) return;
    drag.current = { x: e.clientX, from: e.currentTarget.scrollLeft };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    holdCursor("grabbing");
  };
  const move = (e: PointerEvent<HTMLDivElement>) => { if (drag.current) e.currentTarget.scrollLeft = drag.current.from - (e.clientX - drag.current.x); };
  const go = (way: 1 | -1) => { const el = box.current; el?.scrollBy?.({ left: way * el.clientWidth * STEP, behavior: "smooth" }); };
  return (
    <footer className="footer">
      {lead}
      {more && <button type="button" className="tp" aria-label={t("bar.earlier")} title={t("bar.earlier")} disabled={more === "start"} onClick={() => go(-1)}><Icon name="back" /></button>}
      <div ref={box} role="status" className="footer-status" data-more={more} onScroll={look} onPointerDown={press} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        {shown.map((m, i) => {
          const [icon, colour] = KINDS[m.kind];
          return (
            <div key={i} className="message" data-kind={m.kind} role={m.kind === "err" ? "alert" : undefined}>
              <span className="row" style={{ color: `var(${colour})` }}><Icon name={icon} /></span>
              <span className={m.kind === "err" ? "footer-error" : undefined}>{m.text}</span>
              {m.extra}
              {m.action && <button type="button" className="tb" onClick={m.action.run}>{m.action.icon && <Icon name={m.action.icon} />}{m.action.label}</button>}
            </div>
          );
        })}
      </div>
      {more && <><button type="button" className="tp" aria-label={t("bar.more")} title={t("bar.more")} disabled={more === "end"} onClick={() => go(1)}><Icon name="forward" /></button><span className="vline" /></>}
      {children}
    </footer>
  );
}

/** "Saved to <path>": the path opens its folder (Jakub, 17 Dec 22:50: no Show in folder button). */
export function SavedTo({ saved, show }: { saved: string; show?: (path: string) => void }) {
  return (
    <>{tWith("saved.to", { path: show
      ? <button type="button" className="path-link" onClick={() => show(saved)} title={saved}>{shortPath(saved)}</button>
      : <span title={saved}>{shortPath(saved)}</span> })}</>
  );
}
