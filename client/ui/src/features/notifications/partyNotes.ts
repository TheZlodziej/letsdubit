import { andList } from "../../components/andList";
import type { LobbyView, Player, PlayerView } from "../../ports";
import type { NewNote } from "./notes";
import { overMessage } from "../player/over";
import { closedIdle, closesSoon, warned } from "../lobby/closing";
import { gettingFailed } from "../result/gettingFailed";
import { t } from "../../language";

const place = (code: string | null) => (code ? t("nav.lobby_code", { code }) : undefined);
const CONNECTION = "connection";
const HOST = "host";
/** Notifications about who is connected, for a screen that says so itself. */
export const CONNECTIONS = [CONNECTION, HOST];
const RESULT = "result";
const BACK = "host in lobby";
const CLOSING = "closing";
const GAME = "game";
const DISK = "disk";
/** Notifications that the host cancelled the game, for the lobby. */
export const CANCELLED = [GAME];
const LOST = "lost ";
/** The line of a notification that its take isn't saved; null for another one (DUB-220). */
export const lostLine = (n: { key?: string }): string | null => (n.key?.startsWith(LOST) ? n.key.slice(LOST.length) : null);
export const lostKey = (line: string) => `${LOST}${line}`;
/** The notifications about lines whose take is saved now, or isn't wanted any more: they go. */
export const savedSince = (before: PlayerView | null, after: PlayerView): string[] =>
  (before?.lost ?? []).filter((l) => !after.recording || after.status === "ended" || !after.lost?.includes(l)).map(lostKey);
/** Why a line's take isn't saved. */
export const lostText = (v: PlayerView, i: number): string =>
  t(v.hostDiskFull ? "record.lost_full" : "record.lost", { line: v.lostTexts?.[i] ?? "", host: v.hostName ?? t("common.the_host_first") });
/** What Record says itself: who is connected, and what the host can't save. */
export const onRecord = (v: PlayerView) => [
  ...(v.status === "reconnecting" ? [CONNECTION] : []), ...(v.hostAway ? [HOST] : []), ...(v.hostDiskFull ? [DISK] : []), ...(v.lost ?? []).map(lostKey)];
/** Whether the screen that is open says it itself. */
export const saidThere = (n: NewNote, screen: string, v: PlayerView): boolean =>
  screen === "dub" ? onRecord(v).includes(n.key ?? "") : screen === "result" && n.key === BACK;

type Closing = { closesIn?: number | null };
/** The server closes a lobby that waits for a game (DUB-196). They hear it twice. */
const closingNotes = (before: Closing, after: Closing, text: string | undefined): NewNote[] =>
  warned(after) > warned(before) ? [{ kind: "warn", title: closesSoon(after), text, key: CLOSING }] : [];
/** Pops up also over the screen it's about: whoever let the lobby wait may not be looking at it. */
export const isUrgent = (n: NewNote): boolean => n.key === CLOSING;

function peopleNotes(before: Player[], after: Player[], text: string | undefined, removed: number[] = [], me: number | null = null): NewNote[] {
  const was = new Map(before.map((p) => [p.peer, p]));
  const out: NewNote[] = [];
  for (const p of after) {
    const old = was.get(p.peer);
    was.delete(p.peer);
    if (p.peer === me) continue;
    const key = `person ${p.peer}`;
    if (!old) out.push({ kind: "info", title: t("notes.joined", { name: p.name }), text, key });
    else if (old.connected && !p.connected) out.push({ kind: "lost", title: t("notes.lost", { name: p.name }), text, key });
    else if (!old.connected && p.connected) out.push({ kind: "on", title: t("notes.is_back", { name: p.name }), text, key });
  }
  for (const p of was.values()) if (p.peer !== me) out.push({ kind: "info", title: t(removed.includes(p.peer) ? "notes.was_removed" : "notes.left", { name: p.name }), text, key: `person ${p.peer}` });
  return out;
}

/** Players who left (not who the host removed: that asked about it), and their characters, which have the original voice again (finding 33). */
export function freed(before: LobbyView, after: LobbyView): { peer: number; name: string; characters: string[] }[] {
  const there = new Set(after.players.map((p) => p.peer));
  const original = new Set((after.cast ?? []).filter((c) => c.part.kind === "original").map((c) => c.id));
  return before.players.filter((p) => !there.has(p.peer) && !after.removed?.includes(p.peer))
    .map(({ peer, name }) => ({ peer, name, characters: (before.cast ?? []).filter((c) => c.part.kind === "player" && c.part.name === name && original.has(c.id)).map((c) => c.id) }))
    .filter((f) => f.characters.length);
}

function connectionNotes(before: string, after: string, live: string, text: string | undefined): NewNote[] {
  if (before === live && after === "reconnecting") return [{ kind: "back", title: t("notes.reconnecting"), key: CONNECTION }];
  if (before === "reconnecting" && after === live) return [{ kind: "on", title: t("notes.connected_again"), text, key: CONNECTION }];
  return [];
}

/** Someone's part of the game: how many of their lines have no take yet. */
type Part = { who: string; left: number };

/** Who recorded the last of their lines just now (DUB-193). Someone who comes back to a finished part isn't news. */
function finished(before: Part[], after: Part[]): string[] {
  const left = (parts: Part[], who: string) => parts.filter((p) => p.who === who).reduce((n, p) => n + p.left, 0);
  return [...new Set(after.map((p) => p.who))].filter((who) => left(before, who) > 0 && left(after, who) === 0);
}

const FINISHED = "finished ";
const finishedNote = (name: string, text: string | undefined): NewNote => ({ kind: "info", title: t("notes.finished", { name }), text, key: `${FINISHED}${name}` });
/** About how far the game is: Progress shows it too. */
export const onProgress = (n: NewNote): boolean => !!n.key?.startsWith(FINISHED);

/** The host's lines are "", which is nobody's name. */
const hostParts = (v: LobbyView): Part[] => (v.recording ? v.cast ?? [] : []).flatMap((c) => (c.part.kind === "original" ? [] : [{ who: c.part.kind === "player" ? c.part.name : "", left: c.missing ?? 0 }]));
const playerParts = (v: PlayerView): Part[] => (v.recording ? v.roles ?? [] : []).flatMap((r) => (r.playedBy ? [{ who: r.playedBy, left: r.lines - (r.kept ?? 0) }] : []));

const failed = (v: LobbyView) => (v.cast ?? []).reduce((n, c) => n + (c.clips?.failed ?? 0), 0);

/** What changed in the party you host, as notifications. `game`: one is on, or its Result is open. `local`: nobody sees
 *  its code, so they don't name it (DUB-152). `nameOf`: a character's name by its id. */
export function hostNotes(before: LobbyView | null, after: LobbyView, game = false, local = false, nameOf: (character: string) => string = (c) => c): NewNote[] {
  if (!before || (before.status !== "open" && before.status !== "reconnecting")) return [];
  const text = local ? undefined : place(after.code ?? before.code);
  if (after.status === "closed" && closedIdle(after)) return [{ kind: "warn", title: t("lobby.closed_idle"), text: game ? t("notes.go_on_alone") : undefined, key: CONNECTION }];
  if (after.status === "closed" || after.status === "unreachable") return [{ kind: "err", title: t("notes.ended_server"), text: game ? t("notes.go_on_alone") : undefined, key: CONNECTION }];
  if (after.status !== "open" && after.status !== "reconnecting") return [];
  const now = failed(after);
  // In a game the takes of who left stay in it.
  const gone = game ? [] : freed(before, after);
  const people = peopleNotes(before.players, after.players, text, after.removed).map((n) => {
    const f = gone.find((g) => n.key === `person ${g.peer}`);
    return f ? { ...n, kind: "warn" as const, title: t("lobby.left_keeps", { name: f.name, characters: andList(f.characters.map(nameOf)), n: f.characters.length }) } : n;
  });
  const parts = hostParts(after);
  // The last one is said as "Everyone is done.".
  const done = parts.some((p) => p.left > 0) ? finished(hostParts(before), parts).filter((who) => who) : [];
  return [
    ...connectionNotes(before.status, after.status, "open", text),
    ...closingNotes(before, after, text),
    ...people,
    ...done.map((name) => finishedNote(name, text)),
    ...(now > failed(before) ? [{ kind: "err" as const, title: t("lobby.clips_failed", { n: now }), text, key: "clips" }] : []),
    ...(after.diskFull && !before.diskFull ? [{ kind: "err" as const, title: t("notes.takes_not_saved"), key: DISK }] : []),
  ];
}

const ready = (v: PlayerView) => !!v.result && v.result.of > 0 && v.result.got >= v.result.of && !v.resultNotKept;

/** The screen a player's notification is about, and what its button says (DUB-138). */
export function playerNoteOpens(n: NewNote, v: PlayerView): { to: "record" | "dub" | "lobby" | "result"; label: string } {
  if (n.key === RESULT) return { to: "result", label: v.resultNotKept ? t("nav.result") : t("notes.watch") };
  if (lostLine(n) !== null) return { to: "dub", label: t("record.open_line") };
  if (onProgress(n)) return { to: "record", label: t("nav.progress") };
  return { to: "lobby", label: n.key === BACK ? t("common.back_to_lobby") : t("nav.lobby") };
}

/** What changed in the party you play in. */
export function playerNotes(before: PlayerView | null, after: PlayerView): NewNote[] {
  if (!before || (before.status !== "joined" && before.status !== "reconnecting")) return [];
  const text = place(after.code || before.code);
  if (after.status === "ended") {
    const over = overMessage(after)!;
    return [{ kind: over.kind, title: over.text, text, key: CONNECTION }];
  }
  const failed = gettingFailed(after);
  if (after.status !== "joined" && after.status !== "reconnecting") return [];
  const host = after.hostName ?? t("common.the_host_first");
  const connection = [...connectionNotes(before.status, after.status, "joined", text), ...closingNotes(before, after, text)];
  // Until the host says how things are, all of it was so before this player came (DUB-157).
  if (before.hostName === null) return connection;
  const out = [...connection, ...peopleNotes(before.people, after.people, text, after.removed, after.me)];
  if (!before.hostAway && after.hostAway) out.push({ kind: "lost", title: failed ?? t("notes.lost", { name: host }), text, key: HOST });
  if (before.hostAway && !after.hostAway) out.push({ kind: "on", title: t("notes.is_back", { name: host }), text, key: HOST });
  const lost = (after.lost ?? []).filter((l) => !before.lost?.includes(l));
  // A take that isn't saved says it too.
  if (!before.hostDiskFull && after.hostDiskFull && !lost.length) out.push({ kind: "err", title: t("notes.host_disk_full", { host }), key: DISK });
  for (const l of lost) out.push({ kind: "err", title: lostText(after, after.lost!.indexOf(l)), text, key: lostKey(l) });
  const me = after.people.find((p) => p.peer === after.me)?.name ?? after.name;
  out.push(...finished(playerParts(before), playerParts(after)).filter((who) => who !== me).map((name) => finishedNote(name, text)));
  if (!before.cancelled && after.cancelled) out.push({ kind: "info", title: t("notes.cancelled", { host }), text, key: GAME });
  // One that comes whole at once opens Result by itself.
  if (before.result && !ready(before) && ready(after)) out.push({ kind: "ok", title: t("notes.video_ready"), text, key: RESULT });
  if (!before.resultNotKept && after.resultNotKept) out.push({ kind: "err", title: after.resultNotKept === "disk_full" ? t("notes.video_not_saved_full") : t("notes.video_not_saved"), key: RESULT });
  // A cancelled game sent everyone back already.
  if (before.hostInLobby === false && after.hostInLobby !== false && !after.recording && !after.cancelled) out.push({ kind: "info", title: t("notes.host_back", { host }), text, key: BACK });
  return out;
}
