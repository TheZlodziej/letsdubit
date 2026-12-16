import type { LobbyView, PlayerView } from "../ports";

export interface Connection {
  label: string;
  /** CSS colour of the status dot. */
  dot: string;
}

const OFFLINE: Connection = { label: "Offline", dot: "var(--muted)" };

export function hostConnection(v: LobbyView | null): Connection {
  switch (v?.status) {
    case "open": return { label: "Connected", dot: "var(--ok)" };
    case "connecting": return { label: "Connecting", dot: "var(--warn)" };
    case "reconnecting": return { label: "Reconnecting", dot: "var(--warn)" };
    default: return OFFLINE;
  }
}

export function playerConnection(v: PlayerView): Connection {
  switch (v.status) {
    case "joined": return { label: "Connected", dot: "var(--ok)" };
    case "connecting": return { label: "Connecting", dot: "var(--warn)" };
    case "reconnecting": return { label: "Reconnecting", dot: "var(--warn)" };
    default: return OFFLINE;
  }
}

/** The party's connection, in the lobby panel's header (DUB-22: not in the sidebar any more). */
export function ConnectionStatus({ connection }: { connection: Connection }) {
  return (
    <span role="status" aria-label={connection.label} className="conn">
      <span className="sb-dot" style={{ background: connection.dot }} />
      <span>{connection.label}</span>
    </span>
  );
}
