import type { ServerStatus } from "../../ports";
import { t } from "../../language";

/** Where this computer's own app reaches the server. */
export const localUrl = (s: Pick<ServerStatus, "port">) => `ws://127.0.0.1:${s.port}`;

/** The address players join (DUB-31), the same text wherever a Local party shows or copies it: 192.168.1.20:6767, with
 *  nothing in front (Jakub, 26 Dec: "In local parties you are supposed to use just the server address"). */
export const sharedAddress = (s: Pick<ServerStatus, "port" | "here">) => `${s.here || "127.0.0.1"}:${s.port}`;

/** The web app this server hosts (DUB-31), opened on its own party. /j/local is the party on the server that served
 *  the page: the same /j/… as an online code (Jakub, 18 Dec 03:56: "Maybe we should use a single notation"). */
export const webAppLink = (s: Pick<ServerStatus, "port" | "here">) => `${webAppUrl(s)}/j/local`;

export const DEFAULT_PORT = "6767";

export function portError(raw: string): string | null {
  const n = Number(raw);
  return /^\d+$/.test(raw.trim()) && n >= 1024 && n <= 65535 ? null : t("server.use_port");
}

/** A server's address with nothing in front, 192.168.1.20:6767, when that is enough to join it: with ws://, or with wss://
 *  and an IP address, whose certificate isn't checked either way (DUB-164). Any other stays whole: joinUrl would make a
 *  different one of it. */
export function plainAddress(url: string): string {
  const [, scheme, host, port] = /^(wss?):\/\/([^/]+):(\d+)\/*$/i.exec(url) ?? [];
  return host && (scheme.toLowerCase() === "ws" || isIp(host)) ? `${host}:${port}` : url;
}

/** The address a player joined a local server by, for others to join it by too (DUB-159). Null for one that only this
 *  computer can use. */
export const othersAddress = (server: string): string | null =>
  /^\w+:\/\/(localhost|127\.[\d.]+|\[::1\])(:|\/|$)/i.test(server) ? null : plainAddress(server);

/** A local server a browser joined, as the app joins it: its https page reaches it over wss://, with a certificate the
 *  app doesn't know, and it answers ws:// on the same port (DUB-163). */
export const appUrl = (server: string): string => server.replace(/^wss:(?=.*:\d+\/*$)/i, "ws:");

/** An IPv4 address, or an IPv6 one in brackets. */
export const isIp = (host: string) =>
  /^\[[0-9a-f:.]+\]$/i.test(host) || (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && host.split(".").every((n) => Number(n) <= 255));

/** What a player types as the host's address: an IP address, or a computer's name. */
export const hostError = (host: string): string | null =>
  isIp(host) || (/^[a-z0-9-]+(\.[a-z0-9-]+)*$/i.test(host) && !/^[\d.]+$/.test(host)) ? null : t("server.type_address");

/** "ws://192.168.1.20:6767", with or without ws://, as host and port; null without a port. */
export function splitAddress(raw: string): { host: string; port: string } | null {
  const m = /^(?:(?:ws|http)s?:\/\/)?(\[[^\]]+\]|[^:/\s[\]]+):(\d+)(?:\/.*)?$/i.exec(raw.trim());
  return m && { host: m[1], port: m[2] };
}

/** The server's web app (DUB-31): https://192.168.1.20:6767. */
export const webAppUrl = (s: Pick<ServerStatus, "port" | "here">) => `https://${s.here || "127.0.0.1"}:${s.port}`;

/** The host in "192.168.1.20:", typed up to the port, with or without https://; null for anything else, "https:" too. */
export function hostBeforePort(raw: string): string | null {
  const host = /^(?:(?:ws|http)s?:\/\/)?(\[[^\]]+\]|[^:/\s[\]]+):$/i.exec(raw.trim())?.[1];
  return host && !/^(ws|http)s?$/i.test(host) ? host : null;
}

/** The app joins by the web app's address too (Jakub, 19 Dec 21:47), and by the address as the lobby shows it, with
 *  nothing in front (DUB-116). ws:// is its name here; the app connects encrypted all the same (DUB-164). Anything else
 *  stays as typed. */
export function joinUrl(raw: string): string {
  const typed = raw.trim();
  if (/^wss?:\/\//i.test(typed)) return typed;
  const at = splitAddress(typed);
  if (at) return `ws://${at.host}:${at.port}`;
  const host = /^(\[[^\]]+\]|[^:/\s[\]]+):?$/.exec(typed)?.[1];
  return host ? `ws://${host}:${DEFAULT_PORT}` : typed;
}

/** Where a browser reaches a local server: always encrypted (DUB-164). An https page may not open ws://. */
export const browserUrl = (host: string, port: string) => `wss://${host}:${port}`;
