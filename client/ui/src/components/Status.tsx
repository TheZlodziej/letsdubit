import { Icon, type IconName } from "./Icon";

/** Every status, the same on every screen: its icon, its colour and its word (canvas: Statuses). Green is good, accent
 *  is under way, amber needs you, red failed, grey is off or not yet. */
const STATUSES = {
  connected: ["connected", "--ok", "Connected"],
  connecting: ["working", "--link", "Connecting"],
  reconnecting: ["working", "--warn", "Reconnecting"],
  disconnected: ["disconnected", "--warn", "Disconnected"],
  offline: ["disconnected", "--muted", "Offline"],
  running: ["connected", "--ok", "Running"],
  ready: ["success", "--ok", "Ready"],
  done: ["success", "--ok", "Done"],
  downloading: ["working", "--link", "Downloading"],
  missing: ["todo", "--muted", "Not downloaded"],
  recording: ["recording", "--link", "Recording"],
  original: ["volume", "--muted", "Original voice"],
  sent: ["success", "--ok", "All clips sent"],
  sending: ["working", "--link", "Sending clips"],
  failed: ["error", "--err", "Failed"],
  unfinished: ["warning", "--warn", "Unfinished: try again"],
  voices: ["warning", "--warn", "Voices out of date: regenerate them"],
  todo: ["todo", "--muted", "To record"],
  recorded: ["recording", "--link", "Recorded, saved when you go to the next line"],
  kept: ["success", "--ok", "Saved"],
  later: ["later", "--warn", "Left for later"],
  moved: ["warning", "--warn", "Times changed, record again"],
} as const satisfies Record<string, [IconName, string, string]>;

export type StatusName = keyof typeof STATUSES;

export function Status({ is, text, iconOnly = false, small = false, live = false }: {
  is: StatusName; text?: string;
  /** Only the icon, with the words on hover, where there's no room. */
  iconOnly?: boolean;
  /** 12 px, for the second line of a row. */
  small?: boolean;
  /** Said by screen readers when it changes. */
  live?: boolean;
}) {
  const [icon, colour, name] = STATUSES[is];
  const words = text ?? name;
  return iconOnly
    ? <span role="img" aria-label={words} title={words} className="status" data-status={is} style={{ color: `var(${colour})` }}><Icon name={icon} /></span>
    : <span role={live ? "status" : undefined} aria-label={live ? words : undefined} className="status" data-status={is} data-small={small || undefined} style={{ color: `var(${colour})` }}><Icon name={icon} size={small ? 14 : 16} /><span className="cut">{words}</span></span>;
}
