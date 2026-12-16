import type { ServerStatus } from "../../ports";

/** Every interface: the default (DUB-25). */
export const ALL = "*";

const everywhere = (iface: string) => iface === ALL || iface === "0.0.0.0" || iface === "::" || iface === "[::]";

/** "*" or an IP address; null when fine. */
export function ifaceError(raw: string): string | null {
  const v = raw.trim().replace(/^\[(.*)\]$/, "$1");
  if (v === ALL) return null;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
  if (v4 && v4.slice(1).every((n) => Number(n) <= 255)) return null;
  if (/^[0-9a-fA-F:.]+$/.test(v) && v.includes(":")) return null;
  return "Use * or an IP address, like 192.168.1.20";
}

/** Where this computer's own app reaches the server. */
export function localUrl(s: Pick<ServerStatus, "port" | "iface">): string {
  const iface = (s.iface ?? ALL).replace(/^\[(.*)\]$/, "$1");
  if (everywhere(iface)) return `ws://127.0.0.1:${s.port}`;
  return iface.includes(":") ? `ws://[${iface}]:${s.port}` : `ws://${iface}:${s.port}`;
}
