import { useState, type SyntheticEvent } from "react";
import type { PageAddress, PlayerView } from "../../ports";
import { checkName, checkRelay, nameMessage, partyMessage } from "../profile/rules";
import type { Where } from "../../components/WhereSwitch";
import { DEFAULT_PORT, browserUrl, hostError, isIp, portError, splitAddress, webAppUrl } from "../local-server/address";
import { useLobbyCode } from "./useLobbyCode";
import type { Message } from "../../components/StatusBar";
import { t, tWith } from "../../language";

export interface JoinProps {
  code: string;
  name: string;
  /** The last try, to say why it failed. */
  view: PlayerView;
  /** Browser opened with ?server=… (DUB-31): the address filled in; with no code it is a local server's party. */
  local?: string;
  /** The page's address: a local server's own page starts on Local with it (DUB-36). */
  page?: PageAddress;
  /** The local server joined last. */
  last?: string | null;
  onJoin: (code: string, name: string, server?: string) => void;
  /** Opens the app on this party, null a Local one (DUB-201). */
  onOpenApp?: (code: string | null) => void;
}

export type JoinForm = ReturnType<typeof useJoin>;

/** The web version's Join a party (DUB-5): what is typed, whether it can join and what is wrong. The wide and the phone
 *  view show it (DUB-197). `ready`: nothing else is in the way. */
export function useJoin({ code: initialCode, name: initialName, view, local, page, last, onJoin, onOpenApp }: JoinProps, ready = true) {
  const lobby = useLobbyCode(initialCode);
  const { code, formatted } = lobby;
  // Opened on a local server's party, the page joins it as it is: no field to show (DUB-31; Jakub, 18 Dec 04:22).
  const field = local !== undefined;
  // The page of a local server knows its address; elsewhere the player types the host's (Jakub, 19 Dec 20:12).
  const own = !!page && isIp(page.hostname);
  const usual = own ? { host: page.hostname, port: page.port || DEFAULT_PORT } : { host: "192.168.", port: DEFAULT_PORT };
  const [where, setWhere] = useState<Where>(own && !initialCode ? "local" : "online");
  const [address, setAddress] = useState(() => (own ? null : splitAddress(last ?? "")) ?? usual);
  const typed = !field && where === "local";
  const isUsual = address.host === usual.host && address.port === usual.port;
  const addressErr = typed ? hostError(address.host.trim()) ?? portError(address.port) : null;
  const needCode = !typed && !(field && !initialCode);
  const server = typed ? browserUrl(address.host.trim(), address.port.trim()) : local;
  const serverErr = addressErr ?? (field ? checkRelay(server!) : null);
  const [name, setName] = useState(initialName);
  const [tried, setTried] = useState<{ code: string; name: string; server?: string } | null>(null);
  const nameErr = checkName(name);
  const joining = view.status === "connecting";
  const ok = (!needCode || !!formatted) && !nameErr && !serverErr && ready && !joining;

  // Only for the party the page was opened for.
  const canOpenApp = !!onOpenApp && !typed && (field || !!initialCode) && (!needCode || !!formatted);
  const [appAsked, setAppAsked] = useState(false);
  const openApp = canOpenApp ? () => { setAppAsked(true); onOpenApp!(needCode ? formatted : null); } : undefined;
  const appMsg = appAsked && !joining ? t("join.if_no_app") : "";

  // Say why the last try failed, until the field it was about changes.
  const failed = tried && view.status === "refused" ? view.error : null;
  const nameMsg =
    failed === "name_taken" && tried?.name === name ? partyMessage.taken(name.trim())
    : failed === "name_invalid" && tried?.name === name ? partyMessage.nameLength
    : name && nameErr ? nameMessage[nameErr] : "";
  const codeMsg =
    needCode && lobby.problem ? lobby.problem
    : needCode && failed === "no_such_lobby" && tried?.code === code ? partyMessage.noCode
    : failed === "lobby_full" && tried?.code === code ? partyMessage.full
    : "";
  // All in the status bar, as on Play (Jakub, 19 Dec 22:08).
  const addressMsg = addressErr && !isUsual ? addressErr : typed && failed === "no_such_lobby" ? partyMessage.noParty : "";
  // What is filled in is what was tried: the error isn't about anything else (DUB-216).
  const same = !!tried && tried.code === code && tried.name === name && tried.server === server;
  // A Local party: the browser doesn't trust its certificate until the player says so there (DUB-220).
  const at = server ? splitAddress(server) : null;
  const webApp = at && (typed || isIp(at.host)) ? webAppUrl({ here: at.host, port: Number(at.port) }) : null;
  const unreachable: Message | null = same && webApp && view.status === "unreachable"
    ? { kind: "err", text: tWith("join.local_unreachable", { host: at!.host, link: <a href={webApp} target="_blank" rel="noreferrer">{webApp}</a> }) } : null;
  const serverMsg = !same ? ""
    : view.status === "unreachable" ? (webApp ? "" : t("join.unreachable"))
    : failed === "removed" ? partyMessage.removed
    : failed === "outdated" ? partyMessage.outdated
    : failed === "too_many" ? partyMessage.tooMany
    : "";

  function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (!ok) return;
    setTried({ code, name, server });
    onJoin(needCode ? formatted! : "", name.trim(), server?.trim());
  }

  const pickWhere = (w: Where) => { setWhere(w); setTried(null); };
  const paste = async (into: (text: string) => void) => {
    try {
      into(await navigator.clipboard.readText());
    } catch { /* not allowed: the player can type it */ }
  };

  return {
    lobby, field, where, pickWhere, typed, needCode, address, setAddress, usual, isUsual, addressErr, name, setName, joining, ok, submit, paste,
    addressMsg, serverMsg, unreachable, codeMsg, nameMsg, openApp, appMsg,
  };
}
