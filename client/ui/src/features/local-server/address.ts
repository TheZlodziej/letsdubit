import type { ServerStatus } from "../../ports";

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

/** The web app this server hosts (DUB-31), opened on its own party over wss://. */
export const webAppAddress = (s: Pick<ServerStatus, "port" | "here">) => `https://${s.here || "127.0.0.1"}:${s.port}`;
export const webAppLink = (s: Pick<ServerStatus, "port" | "here">) => {
  const host = `${s.here || "127.0.0.1"}:${s.port}`;
  return `https://${host}/?server=wss://${host}`;
};
