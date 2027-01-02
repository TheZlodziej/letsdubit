import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { ClipboardPort, LobbyView, PlayerView, Profile } from "../../ports";
import { Icon } from "../../components/Icon";
import { Field, FieldButton } from "../../components/Field";
import { Glow } from "../../components/Glow";
import { StatusBar, errors } from "../../components/StatusBar";
import { UseDefault } from "../../components/UseDefault";
import { WhereSwitch, type Where } from "../../components/WhereSwitch";
export type { Where };
import { closedIdle } from "../lobby/closing";
import { checkName, checkRelay, checkWeb, nameMessage, ownLinkBase, partyMessage, relayMessage, webMessage } from "../profile/rules";
import { useLobbyCode } from "../join/useLobbyCode";
import { useRefused } from "../join/useRefused";
import { joinUrl, plainAddress, portError } from "../local-server/address";
import { t, reason } from "../../language";
import type { Party } from "../join/partyLink";

export type Invite = Party & { n: number };

interface Props {
  profile: Profile;
  clipboard?: ClipboardPort;
  /** Host a party: where (remembered), the build's online server, the local server. */
  hostWhere: Where;
  onHostWhere: (w: Where) => void;
  defaultRelay?: () => Promise<string>;
  defaultWeb?: () => Promise<string>;
  /** Local (DUB-50): this computer's address, the server's port, and hosting, which starts the server. Fails with the reason. */
  here?: string;
  port: string;
  onPort: (port: string) => void;
  onHostLocal?: () => Promise<void>;
  /** The last try to host, to say why it failed. */
  hostView: LobbyView | null;
  /** The server of that try; its error goes once another one is filled in. */
  hostTried?: string | null;
  onHost: (relayUrl: string) => Promise<void>;
  /** Opens the update that hosting on Online needs first (DUB-206); absent when this is the latest version. */
  onUpdate?: () => void;
  /** Keeps the Online server and browser link base in the profile. */
  onRelay: (relayUrl: string, webUrl: string) => void;
  /** Join a party: the last try, the server to start with, and the build's online server. */
  player?: PlayerView;
  join?: { initial: string; online: string | null };
  onJoin?: (code: string, name: string, server: string) => void;
  /** The party of the link that opened the app; `n` tells one opening from the next (DUB-201). */
  invite?: Invite;
  /** Singleplayer (DUB-11). */
  onSolo?: () => void;
}

const lines = (...errors: string[]) => errors.filter(Boolean).join("\n");

async function readClipboard(clipboard?: ClipboardPort): Promise<string | null> {
  try {
    return clipboard?.read ? await clipboard.read() : await navigator.clipboard.readText();
  } catch {
    return null;
  }
}

/** H8 Party: pick a mode. Three cards of one size, from the top: Host a party, Join a party, Singleplayer (DUB-36). */
export function PlayScreen(props: Props) {
  // Errors go in the status bar (Jakub, 19 Dec 19:58), all of them (22:08); a card says its own, one per line.
  const [hostErrors, setHostErrors] = useState("");
  const [joinErrors, setJoinErrors] = useState("");
  return (
    <main className="main" aria-labelledby="play-h">
      <Glow />
      <h1 id="play-h" className="sr">{t("play.title")}</h1>
      <div className="play-main">
        <div className="play-cards">
          <HostCard {...props} onError={setHostErrors} />
          {props.onJoin && <JoinCard key={props.invite?.n} {...props} onError={setJoinErrors} />}
          {props.onSolo && (
            <section className="play-card" aria-label={t("play.singleplayer")}>
              <div className="play-card-head">
                <Icon name="person" size={28} />
                <h2 className="h2">{t("play.singleplayer")}</h2>
                <p>{t("play.singleplayer_text")}</p>
              </div>
              <div className="play-card-art" aria-hidden="true"><Icon name="projects" size={96} /></div>
              <button type="button" className="btn pri play-card-go" onClick={props.onSolo}>{t("play.singleplayer_go")}</button>
            </section>
          )}
        </div>
      </div>
      <StatusBar messages={errors(...`${hostErrors}\n${joinErrors}`.split("\n"))} />
    </main>
  );
}

/** Says a card's error in the status bar, "" for none. */
type Says = { onError: (text: string) => void };

function HostCard({ profile, player, hostWhere: where, onHostWhere, defaultRelay, defaultWeb, here, port, onPort, onHostLocal, hostView, hostTried, onHost, onUpdate, onRelay, onError }: Props & Says) {
  const [relay, setRelay] = useState(profile.relayUrl);
  const [web, setWeb] = useState(profile.webUrl);
  const [fallback, setFallback] = useState("");
  useEffect(() => {
    let live = true;
    defaultRelay?.().then((d) => {
      if (!live) return;
      setFallback(d.trim());
      setRelay((r) => (r.trim() === "" ? d.trim() : r));
    }, () => {});
    return () => { live = false; };
  }, [defaultRelay]);
  // null until the build says (no Use default then).
  const [webDefault, setWebDefault] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    defaultWeb?.().then((d) => live && setWebDefault(d.trim()), () => {});
    return () => { live = false; };
  }, [defaultWeb]);
  useEffect(() => setWeb(profile.webUrl), [profile.webUrl]);
  // Codes are only on the server they were made on, so browser links go there too, unless you typed another base (DUB-192).
  const pickRelay = (next: string) => {
    if (webDefault !== null && [webDefault, ownLinkBase(relay)].includes(web.trim())) setWeb(next.trim() === fallback ? webDefault : ownLinkBase(next) ?? webDefault);
    setRelay(next);
  };
  const relayErr = relay.trim() === "" ? null : checkRelay(relay);
  const webErr = checkWeb(web);
  const portErr = portError(port);
  // Why the local server didn't start, until the port changes or the next try.
  const [problem, setProblem] = useState("");
  const [starting, setStarting] = useState(false);
  // Not while you're joining a party: that would end up in both (DUB-216).
  const joining = player?.status === "connecting";
  const canHost = !starting && !joining && (where === "local" ? !!onHostLocal && !portErr : relay.trim() !== "" && !relayErr && !webErr);
  const update = where === "online" ? onUpdate : undefined;
  // Why the last try failed, shown until you host again or fill in another server.
  const same = where === "local" || !hostTried || hostTried === relay.trim();
  const unreachable = same && hostView?.status === "unreachable";
  // The build's own server has no address to check.
  const failed = unreachable ? (where === "online" && relay.trim() === fallback ? t("join.unreachable") : partyMessage.unreachable)
    : same && hostView?.status === "taken" ? t("play.taken")
    : same && hostView?.status === "outdated" ? t("play.outdated")
    : same && hostView?.status === "too_many" ? partyMessage.tooMany
    : same && hostView?.status === "server_full" ? t("play.server_full")
    : hostView?.status === "closed" ? (closedIdle(hostView) ? t("play.closed_idle") : t("play.closed"))
    : "";
  const error = where === "local" ? lines(portErr ?? "", problem || failed) : lines(relayErr ? relayMessage[relayErr] : failed, webErr ? webMessage[webErr] : "");
  useEffect(() => onError(error), [onError, error]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (update) return update();
    if (!canHost) return;
    if (where === "local") {
      setProblem("");
      setStarting(true);
      onHostLocal!().catch((x) => setProblem(t("play.failed", { reason: reason(x) }))).finally(() => setStarting(false));
      return;
    }
    const r = relay.trim(), w = web.trim().replace(/\/+$/, "");
    if (r !== profile.relayUrl || w !== profile.webUrl) onRelay(r, w);
    setStarting(true);
    void onHost(r).finally(() => setStarting(false));
  }

  return (
    <form className="play-card" aria-label={t("play.host")} onSubmit={submit}>
      <div className="play-card-head">
        <Icon name="users" size={28} />
        <h2 className="h2">{t("play.host")}</h2>
        <p>{update ? t("play.host_update") : where === "online" ? t("play.host_online") : t("play.host_local")}</p>
      </div>
      <WhereSwitch label={t("play.where")} value={where} onChange={onHostWhere} />
      {where === "online" && (
        <>
          <div>
            <label className="ilb" htmlFor="host-relay">{t("join.server")}</label>
            <Field id="host-relay" mono autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay}
              placeholder="wss://dub.example.net/relay" aria-invalid={!!relayErr || unreachable || undefined}
              onChange={(e) => pickRelay(e.target.value)}
              actions={<UseDefault disabled={!fallback || relay.trim() === fallback} onClick={() => pickRelay(fallback)} />} />
          </div>
          <div>
            <label className="ilb" htmlFor="host-base">{t("play.link_base")}</label>
            <Field id="host-base" mono autoCorrect="off" autoCapitalize="none" spellCheck={false} value={web}
              placeholder="https://dub.example.net" aria-invalid={!!webErr || undefined} onChange={(e) => setWeb(e.target.value)}
              actions={<UseDefault disabled={webDefault === null || web.trim() === webDefault} onClick={() => setWeb(webDefault ?? "")} />} />
          </div>
        </>
      )}
      {where === "local" && (
        <div>
          <label className="ilb" htmlFor="host-port">{t("join.address")}</label>
          <span className="fld fld-mask mono" aria-invalid={!!portErr || !!problem || undefined}>
            <span className="fld-pre">{here ?? "127.0.0.1"}:</span>
            <input id="host-port" aria-label={t("join.port")} inputMode="numeric" autoComplete="off" spellCheck={false} value={port} disabled={starting}
              aria-invalid={!!portErr || !!problem || undefined} onChange={(e) => { onPort(e.target.value); setProblem(""); }} />
          </span>
        </div>
      )}
      <button type="submit" className="btn pri play-card-go" disabled={!update && !canHost}>{update ? t("app.update") : t("play.host_go")}</button>
    </form>
  );
}

function JoinCard({ profile, clipboard, player, join, invite, onJoin, onError }: Props & Says) {
  const online = join?.online ?? null;
  // Local is remembered with the server last joined: anything but the online one.
  const saved = join?.initial ?? "";
  const savedLocal = !!saved && saved !== online && saved !== profile.relayUrl;
  const [where, setWhere] = useState<Where>((invite ? !invite.code : savedLocal) ? "local" : "online");
  const [server, setServer] = useState(invite?.code ? invite.server : savedLocal ? (profile.relayUrl || online || "") : saved || profile.relayUrl || online || "");
  const [address, setAddress] = useState(invite && !invite.code ? plainAddress(invite.server) : savedLocal ? plainAddress(saved) : "");
  const lobby = useLobbyCode(invite?.code ?? "");
  const { code, formatted } = lobby;
  const [name, setName] = useState(profile.name);
  const [tried, setTried] = useState<{ code: string; name: string; server: string } | null>(null);
  useEffect(() => {
    // The build's online server shows up a moment after the card.
    if (online && !server) setServer(online);
  }, [online, server]);
  const target = where === "online" ? server : joinUrl(address);
  const serverErr = target.trim() === "" ? null : checkRelay(target);
  const nameErr = checkName(name);
  const view = player;
  const joining = view?.status === "connecting";
  const ok = (where === "local" || !!formatted) && !nameErr && target.trim() !== "" && !serverErr && !joining;
  const failed = tried && view?.status === "refused" ? view.error : null;
  // What is filled in is what was tried: the error isn't about anything else (DUB-216).
  const same = !!tried && tried.server === target.trim() && tried.code === code && tried.name === name;
  const unreachable = same && view?.status === "unreachable";
  const nameMsg = failed === "name_taken" && tried?.name === name ? partyMessage.taken(name.trim())
    : failed === "name_invalid" && tried?.name === name ? partyMessage.nameLength
    : name && nameErr ? nameMessage[nameErr] : "";
  const codeMsg = where === "online" && lobby.problem ? lobby.problem
    : failed === "no_such_lobby" && tried?.code === code ? partyMessage.noCode
    : failed === "lobby_full" && tried?.code === code ? partyMessage.full
    : "";
  const addressMsg = failed === "no_such_lobby" && where === "local" && tried?.server === target.trim() ? partyMessage.noParty
    : failed === "lobby_full" && where === "local" ? partyMessage.full
    : "";
  const serverMsg = serverErr ? relayMessage[serverErr] : unreachable ? (view?.error === "not_encrypted" ? partyMessage.notEncrypted : target.trim() === online ? t("join.unreachable") : partyMessage.unreachable) : "";
  const outdated = same && failed === "outdated" ? partyMessage.outdated : same && failed === "too_many" ? partyMessage.tooMany : "";
  const removed = same && failed === "removed" ? partyMessage.removed : "";
  const error = lines(serverMsg, addressMsg, codeMsg, nameMsg, removed, outdated);
  useEffect(() => onError(error), [onError, error]);
  const box = useRefused(joining, serverMsg || addressMsg ? (where === "online" ? "join-relay" : "join-address") : codeMsg ? "join-code" : nameMsg && "join-name");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok || !onJoin) return;
    setTried({ code, name, server: target.trim() });
    onJoin(where === "online" ? formatted! : "", name.trim(), target.trim());
  }

  async function paste(set: (v: string) => void) {
    const text = await readClipboard(clipboard);
    if (text !== null) set(text.trim());
  }

  const serverField = (id: string, label: string, value: string, set: (v: string) => void, extra: ReactNode, placeholder: string) => (
    <div>
      <label className="ilb" htmlFor={id}>{label}</label>
      <Field id={id} mono autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder={placeholder}
        value={value} onChange={(e) => set(e.target.value)} aria-invalid={!!serverMsg || !!addressMsg || undefined} actions={extra} />
    </div>
  );

  return (
    <form ref={box} className="play-card" aria-label={t("join.title")} onSubmit={submit} noValidate>
      <div className="play-card-head">
        <Icon name="join" size={28} />
        <h2 className="h2">{t("join.title")}</h2>
        <p>{where === "online" ? t("join.enter_code") : t("join.enter_address")}</p>
      </div>
      <WhereSwitch label={t("join.where")} value={where} onChange={(w) => { setWhere(w); setTried(null); }} />
      {where === "online"
        ? serverField("join-relay", t("join.server"), server, setServer, <>
            <UseDefault disabled={!online || server.trim() === online} onClick={() => setServer(online ?? "")} />
            <FieldButton icon="paste" label={t("join.paste_server")} onClick={() => paste(setServer)} />
          </>, "wss://dub.example.net/relay")
        : serverField("join-address", t("join.address"), address, setAddress,
            <FieldButton icon="paste" label={t("join.paste_address")} onClick={() => paste(setAddress)} />, "192.168.0.12:6767")}
      {where === "online" && (
        <div>
          <label className="ilb" htmlFor="join-code">{t("join.code")}</label>
          <Field id="join-code" mono placeholder="KXR-428" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
            value={code} onChange={(e) => lobby.type(e.target.value)} onBlur={lobby.leave} aria-invalid={!!codeMsg || undefined}
            onClear={() => lobby.type("")} actions={<FieldButton icon="paste" label={t("join.paste_code")} onClick={() => paste(lobby.paste)} />} />
        </div>
      )}
      <div>
        <label className="ilb" htmlFor="join-name">{t("join.name")}</label>
        <input id="join-name" className="fld" autoComplete="nickname" maxLength={24} value={name} onChange={(e) => setName(e.target.value)}
          aria-invalid={!!nameMsg || undefined} />
      </div>
      <button type="submit" className="btn pri play-card-go" disabled={!ok}>{joining ? t("join.joining") : t("join.go")}</button>
    </form>
  );
}
