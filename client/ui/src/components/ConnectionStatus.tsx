import type { LobbyView, PlayerView } from "../ports";
import { Status, type StatusName } from "./Status";

export function connectionOf(v: LobbyView | PlayerView | null): StatusName {
  switch (v?.status) {
    case "open":
    case "joined": return "connected";
    case "connecting": return "connecting";
    case "reconnecting": return "reconnecting";
    default: return "offline";
  }
}

/** The party's connection, in the lobby panel's header (DUB-22: not in the sidebar any more). */
export function ConnectionStatus({ connection }: { connection: StatusName }) {
  return <Status is={connection} live />;
}
