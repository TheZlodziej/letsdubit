import { andList } from "../../components/andList";
import type { LobbyView, Player, PlayerView } from "../../ports";
import type { NewNote } from "./notes";
import { t } from "../../language";

const place = (code: string | null) => (code ? t("nav.lobby_code", { code }) : undefined);
const CONNECTION = "connection";
const RESULT = "result";
const BACK = "host in lobby";

function peopleNotes(before: Player[], after: Player[], text: string | undefined, me: number | null = null): NewNote[] {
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
  for (const p of was.values()) if (p.peer !== me) out.push({ kind: "info", title: t("notes.left", { name: p.name }), text, key: `person ${p.peer}` });
  return out;
}

/** Players who left, and their characters, which have the original voice again (finding 33). */
export function freed(before: LobbyView, after: LobbyView): { peer: number; name: string; characters: string[] }[] {
  const there = new Set(after.players.map((p) => p.peer));
  const original = new Set((after.cast ?? []).filter((c) => c.part.kind === "original").map((c) => c.id));
  return before.players.filter((p) => !there.has(p.peer))
    .map(({ peer, name }) => ({ peer, name, characters: (before.cast ?? []).filter((c) => c.part.kind === "player" && c.part.name === name && original.has(c.id)).map((c) => c.id) }))
    .filter((f) => f.characters.length);
}

function connectionNotes(before: string, after: string, live: string, text: string | undefined): NewNote[] {
  if (before === live && after === "reconnecting") return [{ kind: "back", title: t("notes.reconnecting"), key: CONNECTION }];
  if (before === "reconnecting" && after === live) return [{ kind: "on", title: t("notes.connected_again"), text, key: CONNECTION }];
  return [];
}

const failed = (v: LobbyView) => (v.cast ?? []).reduce((n, c) => n + (c.clips?.failed ?? 0), 0);

/** What changed in the party you host, as notifications. `game`: one is on, or its Result is open. `local`: nobody sees
 *  its code, so they don't name it (DUB-152). `nameOf`: a character's name by its id. */
export function hostNotes(before: LobbyView | null, after: LobbyView, game = false, local = false, nameOf: (character: string) => string = (c) => c): NewNote[] {
  if (!before || (before.status !== "open" && before.status !== "reconnecting")) return [];
  const text = local ? undefined : place(after.code ?? before.code);
  if (after.status === "closed" || after.status === "unreachable") return [{ kind: "err", title: t("notes.ended_server"), text: game ? t("notes.go_on_alone") : undefined, key: CONNECTION }];
  if (after.status !== "open" && after.status !== "reconnecting") return [];
  const now = failed(after);
  // In a game the takes of who left stay in it.
  const gone = game ? [] : freed(before, after);
  const people = peopleNotes(before.players, after.players, text).map((n) => {
    const f = gone.find((g) => n.key === `person ${g.peer}`);
    return f ? { ...n, kind: "warn" as const, title: t("lobby.left_keeps", { name: f.name, characters: andList(f.characters.map(nameOf)), n: f.characters.length }) } : n;
  });
  return [
    ...connectionNotes(before.status, after.status, "open", text),
    ...people,
    ...(now > failed(before) ? [{ kind: "err" as const, title: t("lobby.clips_failed", { n: now }), text, key: "clips" }] : []),
    ...(after.diskFull && !before.diskFull ? [{ kind: "err" as const, title: t("notes.takes_not_saved"), key: "disk" }] : []),
  ];
}

const ready = (v: PlayerView) => !!v.result && v.result.of > 0 && v.result.got >= v.result.of && !v.resultNotKept;

/** The screen a player's notification is about, and what its button says (DUB-138). */
export function playerNoteOpens(n: NewNote, v: PlayerView): { to: "record" | "lobby" | "result"; label: string } {
  if (n.key === RESULT) return { to: "result", label: v.resultNotKept ? t("nav.result") : t("notes.watch") };
  if (n.key === "game" && v.recording) return { to: "record", label: t("nav.progress") };
  return { to: "lobby", label: n.key === BACK ? t("common.back_to_lobby") : t("nav.lobby") };
}

/** What changed in the party you play in. */
export function playerNotes(before: PlayerView | null, after: PlayerView): NewNote[] {
  if (!before || (before.status !== "joined" && before.status !== "reconnecting")) return [];
  const text = place(after.code || before.code);
  if (after.status === "ended") {
    return after.ended === "kicked"
      ? [{ kind: "err", title: t("notes.removed"), text, key: CONNECTION }]
      : [{ kind: "info", title: t("notes.ended"), text, key: CONNECTION }];
  }
  if (after.status !== "joined" && after.status !== "reconnecting") return [];
  const host = after.hostName ?? t("common.the_host_first");
  const connection = connectionNotes(before.status, after.status, "joined", text);
  // Until the host says how things are, all of it was so before this player came (DUB-157).
  if (before.hostName === null) return connection;
  const out = [...connection, ...peopleNotes(before.people, after.people, text, after.me)];
  if (!before.hostAway && after.hostAway) out.push({ kind: "lost", title: t("notes.lost", { name: host }), text, key: "host" });
  if (before.hostAway && !after.hostAway) out.push({ kind: "on", title: t("notes.is_back", { name: host }), text, key: "host" });
  if (!before.hostDiskFull && after.hostDiskFull) out.push({ kind: "err", title: t("notes.host_disk_full", { host }), key: "disk" });
  if (after.lost?.some((l) => !before.lost?.includes(l))) out.push({ kind: "err", title: t("notes.take_not_saved"), key: "lost" });
  if (!before.recording && after.recording) out.push({ kind: "info", title: t("notes.started", { host }), text, key: "game" });
  if (!before.cancelled && after.cancelled) out.push({ kind: "info", title: t("notes.cancelled", { host }), text, key: "game" });
  // One that comes whole at once opens Result by itself.
  if (before.result && !ready(before) && ready(after)) out.push({ kind: "ok", title: t("notes.video_ready"), text, key: RESULT });
  if (!before.resultNotKept && after.resultNotKept) out.push({ kind: "err", title: after.resultNotKept === "disk_full" ? t("notes.video_not_saved_full") : t("notes.video_not_saved"), key: RESULT });
  // A cancelled game sent everyone back already.
  if (before.hostInLobby === false && after.hostInLobby !== false && !after.recording && !after.cancelled) out.push({ kind: "info", title: t("notes.host_back", { host }), text, key: BACK });
  return out;
}
