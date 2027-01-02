import { Icon, type IconName } from "./Icon";
import { t } from "../language";

/** Every status, the same on every screen: its icon, its colour and its word's key (canvas: Statuses). Green is good, accent
 *  is under way, amber needs you, red failed, grey is off or not yet. */
const STATUSES = {
  connected: ["connected", "--ok", "status.connected"],
  connecting: ["working", "--link", "status.connecting"],
  reconnecting: ["working", "--warn", "status.reconnecting"],
  disconnected: ["disconnected", "--warn", "status.disconnected"],
  offline: ["disconnected", "--muted", "status.offline"],
  running: ["connected", "--ok", "status.running"],
  ready: ["success", "--ok", "status.ready"],
  done: ["success", "--ok", "status.done"],
  downloading: ["working", "--link", "status.downloading"],
  missing: ["todo", "--muted", "status.missing"],
  recording: ["recording", "--link", "status.recording"],
  original: ["volume", "--muted", "common.original_voice"],
  sent: ["success", "--ok", "status.sent"],
  sending: ["working", "--link", "status.sending"],
  sendingTakes: ["working", "--link", "status.sending_takes"],
  left: ["disconnected", "--muted", "status.left"],
  failed: ["error", "--err", "status.failed"],
  unfinished: ["warning", "--warn", "status.unfinished"],
  voices: ["warning", "--warn", "status.voices"],
  todo: ["todo", "--muted", "status.todo"],
  recorded: ["recording", "--link", "status.recorded"],
  kept: ["success", "--ok", "common.saved"],
  later: ["later", "--warn", "status.later"],
  moved: ["warning", "--warn", "status.moved"],
  empty: ["warning", "--warn", "status.no_characters"],
  gone: ["warning", "--warn", "status.gone"],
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
  const words = text ?? t(name);
  return iconOnly
    ? <span role="img" aria-label={words} title={words} className="status" data-status={is} style={{ color: `var(${colour})` }}><Icon name={icon} /></span>
    : <span role={live ? "status" : undefined} aria-label={live ? words : undefined} className="status" data-status={is} data-small={small || undefined} style={{ color: `var(${colour})` }}><Icon name={icon} size={small ? 14 : 16} /><span className="cut" title={words}>{words}</span></span>;
}
