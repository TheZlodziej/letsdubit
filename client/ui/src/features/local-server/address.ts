import type { PageAddress, ServerStatus } from "../../ports";

/** Where this computer's own app reaches the server. */
export const localUrl = (s: Pick<ServerStatus, "port">) => `ws://127.0.0.1:${s.port}`;

/** The address players join (DUB-31): ws://192.168.1.20:6767. */
export const sharedUrl = (s: Pick<ServerStatus, "port" | "here">) => `ws://${s.here || "127.0.0.1"}:${s.port}`;

/** The website players open: the Browser link base, else the site of an online relay at wss://<site>/relay. */
export function websiteOf(webUrl: string, onlineRelay: string): string | null {
  const web = webUrl.trim().replace(/\/+$/, "");
  if (web) return web;
  const m = /^(wss?):\/\/([^/]+)\/relay\/?$/.exec(onlineRelay.trim());
  return m ? `${m[1] === "wss" ? "https" : "http"}://${m[2]}` : null;
}

/** A link that opens the website on this server's party (DUB-31): <site>/?server=ws://192.168.1.20:6767. */
export const browserLink = (website: string, server: string) => `${website}/?server=${server}`;

/** The web app this server hosts (DUB-31), opened on its own party. /j/local is the party on the server that served
 *  the page: the same /j/… as an online code (Jakub, 18 Dec 03:56: "Maybe we should use a single notation"). */
export const webAppLink = (s: Pick<ServerStatus, "port" | "here">) => `${webAppUrl(s)}/j/local`;

export const DEFAULT_PORT = "6767";

export function portError(raw: string): string | null {
  const n = Number(raw);
  return /^\d+$/.test(raw.trim()) && n >= 1024 && n <= 65535 ? null : "Use a port from 1024 to 65535";
}

/** An IPv4 address, or an IPv6 one in brackets. */
export const isIp = (host: string) =>
  /^\[[0-9a-f:.]+\]$/i.test(host) || (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && host.split(".").every((n) => Number(n) <= 255));

/** What a player types as the host's address: an IP address, or a computer's name. */
export const hostError = (host: string): string | null =>
  isIp(host) || (/^[a-z0-9-]+(\.[a-z0-9-]+)*$/i.test(host) && !/^[\d.]+$/.test(host)) ? null : "Type the host’s address, like 192.168.1.20";

/** "ws://192.168.1.20:6767", with or without ws://, as host and port; null without a port. */
export function splitAddress(raw: string): { host: string; port: string } | null {
  const m = /^(?:(?:ws|http)s?:\/\/)?(\[[^\]]+\]|[^:/\s]+):(\d+)(?:\/.*)?$/i.exec(raw.trim());
  return m && { host: m[1], port: m[2] };
}

/** The server's web app (DUB-31), the address a local lobby shows: https://192.168.1.20:6767. */
export const webAppUrl = (s: Pick<ServerStatus, "port" | "here">) => `https://${s.here || "127.0.0.1"}:${s.port}`;

/** The app joins by the web app's address too (Jakub, 19 Dec 21:47): the same server over ws://. Anything else stays as typed. */
export function joinUrl(raw: string): string {
  const web = /^https?:/i.test(raw.trim()) ? splitAddress(raw) : null;
  return web ? `ws://${web.host}:${web.port}` : raw.trim();
}

/** Where a browser reaches a local server: wss:// for the server its https page came from, else ws://. */
export const browserUrl = (host: string, port: string, page: PageAddress) =>
  `${page.protocol === "https:" && page.hostname === host ? "wss" : "ws"}://${host}:${port}`;
