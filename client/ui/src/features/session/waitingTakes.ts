import { message, type Message } from "../../components/StatusBar";
import { andPeople } from "../../components/peopleList";
import type { LobbyView } from "../../ports";
import { t } from "../../language";

/** What the host waits for before ending the recording (DUB-219): takes still on their way, and the lines of whoever lost
 *  connection, until they're back or removed. Empty when nothing would be missed. */
export function waitingTakes(view: LobbyView): Message[] {
  const onTheirWay = (peer: number) => view.sending?.find((s) => s.peer === peer)?.takes ?? 0;
  const misses = (name: string) => !!view.cast?.some((c) => c.part.kind === "player" && c.part.name === name && (c.missing ?? 0) > 0);
  const gone = view.players.filter((p) => !p.connected && (onTheirWay(p.peer) > 0 || misses(p.name)));
  const sending = view.players.filter((p) => p.connected && onTheirWay(p.peer) > 0);
  const names = (of: typeof gone) => andPeople(of.map((p) => p.name));
  return [
    message("lost", !!gone.length && t("progress.waiting_takes_of", { names: names(gone) })),
    message("work", !!sending.length && t("progress.waiting_takes", { names: names(sending), n: sending.reduce((n, p) => n + onTheirWay(p.peer), 0) })),
  ].filter((m) => !!m);
}

/** Who is recording a line right now, before the host ends it. */
export const takingNow = (view: LobbyView): string[] => view.players.filter((p) => view.taking?.includes(p.peer)).map((p) => p.name);
