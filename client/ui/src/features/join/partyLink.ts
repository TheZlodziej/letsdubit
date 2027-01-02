import { checkRelay } from "../profile/rules";
import type { ClipboardPort, PageAddress } from "../../ports";
import { formatCode } from "./code";

/** A party to join: its server, and its lobby code; a Local party has none. */
export interface Party { code: string | null; server: string }

/** The link that opens the app on a party (DUB-201): letsdubit://join/KXR-428?server=wss://…, or /local as in a page's /j/local. */
export const partyLink = ({ code, server }: Party) => `letsdubit://join/${code ?? "local"}?server=${encodeURIComponent(server)}`;

/** The party in such a link. Any page can open one: null for anything that isn't exactly that. */
export function readPartyLink(link: string): Party | null {
  const [, at, query] = /^letsdubit:\/\/join\/([^/?#]+)\/?\?([^#]*)$/i.exec(link) ?? [];
  const server = new URLSearchParams(query).get("server");
  if (!at || !server || checkRelay(server)) return null;
  const code = formatCode(at);
  return code || at === "local" ? { code, server } : null;
}

/** A party's page, and where its link is copied to. */
export interface PageLink { url: string; clipboard: ClipboardPort }
export const pageUrl = ({ protocol, hostname, port }: PageAddress, code: string | null) => `${protocol}//${hostname}${port && `:${port}`}/j/${code ?? "local"}`;
