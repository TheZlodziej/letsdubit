import { Icon } from "./Icon";

/** How a person's connection shows on their icon's corner (Jakub, 17 Dec 21:00). */
export type Link = "connected" | "connecting" | "away";

const DOT: Record<Link, [string, React.CSSProperties]> = {
  connected: ["Connected", { background: "var(--ok)" }],
  connecting: ["Connecting", { background: "var(--warn)" }],
  away: ["Disconnected", { background: "var(--surface)", border: "1.5px solid var(--muted)" }],
};

/** A person's device as a grey icon, in the Connected list and the lobbies (Jakub, 17 Dec 20:24), with their connection as a dot. */
export function DeviceIcon({ device, link }: { device: "desktop" | "browser" | string; link?: Link }) {
  const label = device.toLowerCase() === "browser" ? "Browser" : "Desktop";
  return (
    <span className="srv-device" role="img" aria-label={label} title={label}>
      <Icon name={label === "Browser" ? "browser" : "desktop"} size={18} />
      {link && <span className="person-dot" title={DOT[link][0]} style={DOT[link][1]} />}
    </span>
  );
}
