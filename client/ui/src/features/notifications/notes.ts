import type { MessageKind } from "../../components/StatusBar";
import { t } from "../../language";

export interface NewNote {
  kind: MessageKind;
  title: string;
  text?: string;
  /** One that replaces the last one with the same key: a connection that drops and comes back is one note, not two. */
  key?: string;
  /** Its button: the screen it's about, or what to do. */
  action?: { label: string; run: () => void; /** It can't be pressed now; the text says why. */ disabled?: boolean };
  /** About a party: it leaves the screen when that is over (DUB-157). */
  party?: true;
  /** The screen its button opens. */
  opens?: string;
}
export interface Note extends NewNote { id: number; at: number; read: boolean; /** Not popped up any more. */ quiet: boolean }

export interface Notes {
  /** `seen`: its screen is open, so it goes in the list as read and nothing pops up. */
  add(note: NewNote, seen?: boolean): void;
  read(id: number): void;
  readAll(): void;
  /** Takes one, or all, off the screen; they stay in the list. */
  hide(id?: number): void;
  /** A party is over, or the next one starts: its notes leave the screen, and their buttons lead nowhere any more. */
  partyOver(): void;
  /** This screen is no place to go any more: a game starts and the lobby waits until it ends, or the game is over (DUB-216). */
  gone(screen: string): void;
  /** A project was deleted: its notes' buttons lead nowhere any more (DUB-217). */
  projectGone(id: string): void;
  /** What the one with this key was about is over: it goes, from the list too (DUB-220). */
  drop(key: string): void;
  /** Something about the one with this key is different now: it stays where it is, read or not (DUB-222). */
  change(key: string, now: Partial<NewNote>): void;
  clear(): void;
  list(): readonly Note[];
  subscribe(listener: () => void): () => void;
}

/** The oldest go once there are more than this. */
const MOST = 100;

/** Everything that happened since the app opened, newest first. Nothing is saved. */
export function createNotes(now: () => number = Date.now): Notes {
  let notes: readonly Note[] = [];
  let next = 1;
  const listeners = new Set<() => void>();
  const set = (to: readonly Note[]) => { notes = to; listeners.forEach((l) => l()); };
  return {
    add: (note, seen = false) => set([{ ...note, id: next++, at: now(), read: seen, quiet: seen }, ...notes.filter((n) => !note.key || n.key !== note.key)].slice(0, MOST)),
    read: (id) => set(notes.map((n) => (n.id === id ? { ...n, read: true } : n))),
    readAll: () => set(notes.map((n) => ({ ...n, read: true }))),
    hide: (id) => set(notes.map((n) => (id === undefined || n.id === id ? { ...n, quiet: true } : n))),
    partyOver: () => set(notes.map((n) => (n.party ? { ...n, quiet: true, action: undefined } : n))),
    gone: (screen) => { if (notes.some((n) => n.opens === screen && n.action)) set(notes.map((n) => (n.opens === screen ? { ...n, action: undefined } : n))); },
    projectGone: (id) => set(notes.map((n) => (n.key === `project ${id}` ? { ...n, action: undefined } : n))),
    drop: (key) => { if (notes.some((n) => n.key === key)) set(notes.filter((n) => n.key !== key)); },
    change: (key, now) => { if (notes.some((n) => n.key === key)) set(notes.map((n) => (n.key === key ? { ...n, ...now } : n))); },
    clear: () => set([]),
    list: () => notes,
    subscribe: (l) => { listeners.add(l); return () => void listeners.delete(l); },
  };
}

export type Filter = "all" | "errors" | "warnings" | "info";
const WARNINGS: MessageKind[] = ["warn", "lost", "back"];
export const matches = (n: Note, f: Filter) =>
  f === "all" || (f === "errors" ? n.kind === "err" : f === "warnings" ? WARNINGS.includes(n.kind) : n.kind !== "err" && !WARNINGS.includes(n.kind));

/** "Just now", "5 min ago", "2 h ago". */
export function ago(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000);
  return min < 1 ? t("notes.now") : min < 60 ? t("notes.min_ago", { m: min }) : t("notes.hours_ago", { h: Math.floor(min / 60) });
}
