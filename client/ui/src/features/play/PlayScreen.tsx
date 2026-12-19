import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { ClipboardPort, LobbyView, PlayerView, Profile, ServerStatus } from "../../ports";
import { Icon } from "../../components/Icon";
import { UseDefault } from "../../components/UseDefault";
import { WhereSwitch, type Where } from "../../components/WhereSwitch";
export type { Where };
import { checkName, checkRelay, checkWeb, nameMessage, relayMessage, webMessage } from "../profile/rules";
import { formatCode } from "../join/code";
import { joinUrl, localUrl } from "../local-server/address";


interface Props {
  profile: Profile;
  clipboard?: ClipboardPort;
  /** Host a party: where (remembered), the build's online server, the local server. */
  hostWhere: Where;
  onHostWhere: (w: Where) => void;
  defaultRelay?: () => Promise<string>;
  defaultWeb?: () => Promise<string>;
  server?: ServerStatus | null;
  onOpenServer?: () => void;
  /** The last try to host, to say why it failed. */
  hostView: LobbyView | null;
  onHost: (relayUrl: string) => void;
  /** Keeps the Online server and browser link base in the profile. */
  onRelay: (relayUrl: string, webUrl: string) => void;
  /** Join a party: the last try, the server to start with, and the build's online server. */
  player?: PlayerView;
  join?: { initial: string; online: string | null };
  onJoin?: (code: string, name: string, server: string) => void;
  /** Singleplayer (DUB-11's Dub alone). */
  onSolo?: () => void;
}

async function readClipboard(clipboard?: ClipboardPort): Promise<string | null> {
  try {
    return clipboard?.read ? await clipboard.read() : await navigator.clipboard.readText();
  } catch {
    return null;
  }
}

/** H8 Party: pick a mode. Three cards of one size, from the top: Host a party, Join a party, Singleplayer (DUB-36). */
export function PlayScreen(props: Props) {
  // Errors go in the status bar (Jakub, 19 Dec 19:58): the card that had the last one first.
  const [errors, setErrors] = useState({ host: "", join: "", last: "host" as "host" | "join" });
  const hostError = useCallback((host: string) => setErrors((e) => ({ ...e, host, last: host ? "host" : e.last })), []);
  const joinError = useCallback((join: string) => setErrors((e) => ({ ...e, join, last: join ? "join" : e.last })), []);
  const error = errors[errors.last] || errors.host || errors.join;
  return (
    <main className="main" aria-labelledby="play-h">
      <div className="phd"><h1 id="play-h" style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>Play</h1></div>
      <div className="play-main">
        <div className="play-cards">
          <HostCard {...props} onError={hostError} />
          {props.onJoin && <JoinCard {...props} onError={joinError} />}
          {props.onSolo && (
            <section className="play-card" aria-label="Singleplayer">
              <div className="play-card-head">
                <span className="play-card-icon"><Icon name="person" size={22} /></span>
                <h2>Singleplayer</h2>
                <p>Voice every character yourself.</p>
              </div>
              <button type="button" className="btn pri play-card-go" onClick={props.onSolo}>Start singleplayer</button>
            </section>
          )}
        </div>
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">{error && <span style={{ fontSize: 12, color: "var(--rec-text)" }}>{error}</span>}</div>
      </footer>
    </main>
  );
}

/** Says a card's error in the status bar, "" for none. */
type Says = { onError: (text: string) => void };

function HostCard({ profile, hostWhere: where, onHostWhere, defaultRelay, defaultWeb, server, onOpenServer, hostView, onHost, onRelay, onError }: Props & Says) {
  const [relay, setRelay] = useState(profile.relayUrl);
  const [web, setWeb] = useState(profile.webUrl ?? "");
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
  useEffect(() => setWeb(profile.webUrl ?? ""), [profile.webUrl]);
  const relayErr = relay.trim() === "" ? null : checkRelay(relay);
  const webErr = checkWeb(web);
  const localOn = !!server?.running;
  const canHost = where === "local" ? localOn : relay.trim() !== "" && !relayErr && !webErr;
  // Why the last try failed, shown until you host again.
  const failed = hostView?.status === "unreachable" ? "Error: can't reach this server. Check its address."
    : hostView?.status === "taken" ? "Error: this server already has a party."
    : hostView?.status === "closed" ? "Error: the lobby closed. Host a new party."
    : "";
  const error = where === "local" ? failed : relayErr ? relayMessage[relayErr] : failed || (webErr ? webMessage[webErr] : "");
  useEffect(() => onError(error), [onError, error]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!canHost) return;
    if (where === "local") return onHost(localUrl(server!));
    const r = relay.trim(), w = web.trim().replace(/\/+$/, "");
    if (r !== profile.relayUrl || w !== (profile.webUrl ?? "")) onRelay(r, w);
    onHost(r);
  }

  return (
    <form className="play-card" aria-label="Host a party" onSubmit={submit}>
      <div className="play-card-head">
        <span className="play-card-icon"><Icon name="users" size={22} /></span>
        <h2>Host a party</h2>
        <p>{where === "online" ? "Get a code for your friends." : "Share your server address with your friends."}</p>
      </div>
      <WhereSwitch label="Where to host" value={where} onChange={onHostWhere} />
      {where === "online" && (
        <>
          <div>
            <label className="ilb" htmlFor="host-relay">Server</label>
            <span className="host-field">
              <input id="host-relay" className="fld mono" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay}
                placeholder="wss://dub.example.net/relay" aria-invalid={!!relayErr || hostView?.status === "unreachable" || undefined}
                onChange={(e) => setRelay(e.target.value)} />
              <UseDefault disabled={!fallback || relay.trim() === fallback} onClick={() => setRelay(fallback)} />
            </span>
          </div>
          <div>
            <label className="ilb" htmlFor="host-base">Browser link base</label>
            <span className="host-field">
              <input id="host-base" className="fld mono" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={web}
                placeholder="https://dub.example.net" aria-invalid={!!webErr || undefined} onChange={(e) => setWeb(e.target.value)} />
              <UseDefault disabled={webDefault === null || web.trim() === webDefault} onClick={() => setWeb(webDefault ?? "")} />
            </span>
          </div>
        </>
      )}
      {/* The local server has to run first (Jakub, 19 Dec 15:21). */}
      {where === "local" && !localOn
        ? <button type="button" className="btn pri play-card-go" onClick={onOpenServer} disabled={!onOpenServer}><Icon name="server" size={14} />Open Local server</button>
        : <button type="submit" className="btn pri play-card-go" disabled={!canHost}>Host party</button>}
    </form>
  );
}

function JoinCard({ profile, clipboard, player, join, onJoin, onError }: Props & Says) {
  const online = join?.online ?? null;
  // Local is remembered with the server last joined: anything but the online one.
  const saved = join?.initial ?? "";
  const savedLocal = !!saved && saved !== online && saved !== profile.relayUrl;
  const [where, setWhere] = useState<Where>(savedLocal ? "local" : "online");
  const [server, setServer] = useState(savedLocal ? (profile.relayUrl || online || "") : saved || profile.relayUrl || online || "");
  const [address, setAddress] = useState(savedLocal ? saved : "");
  const [code, setCode] = useState("");
  const [name, setName] = useState(profile.name);
  const [tried, setTried] = useState<{ code: string; name: string; server: string } | null>(null);
  useEffect(() => {
    // The build's online server shows up a moment after the card.
    if (online && !server) setServer(online);
  }, [online, server]);
  const target = where === "online" ? server : joinUrl(address);
  const serverErr = target.trim() === "" ? null : checkRelay(target);
  const formatted = formatCode(code);
  const nameErr = checkName(name);
  const view = player;
  const joining = view?.status === "connecting";
  const ok = (where === "local" || !!formatted) && !nameErr && target.trim() !== "" && !serverErr && !joining;
  const failed = tried && view?.status === "refused" ? view.error : null;
  const unreachable = !!tried && view?.status === "unreachable" && tried.server === target.trim();
  const nameMsg = failed === "name_taken" && tried?.name === name ? `Error: ${name.trim()} is taken. Pick another name.`
    : failed === "name_invalid" && tried?.name === name ? "Error: use 1 to 24 characters."
    : name && nameErr ? nameMessage[nameErr] : "";
  const codeMsg = failed === "no_such_lobby" && tried?.code === code ? "Error: no party with this code."
    : failed === "lobby_full" && tried?.code === code ? "Error: this party is full (8 people)."
    : "";
  const addressMsg = failed === "no_such_lobby" && where === "local" && tried?.server === target.trim() ? "Error: no party on this server yet."
    : failed === "lobby_full" && where === "local" ? "Error: this party is full (8 people)."
    : "";
  const serverMsg = serverErr ? relayMessage[serverErr] : unreachable ? "Error: can't reach this server. Check its address." : "";
  const outdated = view?.status === "refused" && view.error === "outdated" ? "Update Let's dub it! to join this party." : "";
  const error = serverMsg || addressMsg || codeMsg || nameMsg || outdated;
  useEffect(() => onError(error), [onError, error]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok || !onJoin) return;
    setTried({ code, name, server: target.trim() });
    onJoin(where === "online" ? formatted! : "", name.trim(), target.trim());
  }

  async function paste(set: (v: string) => void, asCode: boolean) {
    const text = await readClipboard(clipboard);
    if (text !== null) set(asCode ? formatCode(text) ?? text.trim() : text.trim());
  }

  const serverField = (id: string, label: string, value: string, set: (v: string) => void, extra: ReactNode, placeholder: string) => (
    <div>
      <label className="ilb" htmlFor={id}>{label}</label>
      <span className="host-field">
        <input id={id} className="fld mono" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder={placeholder}
          value={value} onChange={(e) => set(e.target.value)} aria-invalid={!!serverMsg || !!addressMsg || undefined} />
        {extra}
      </span>
    </div>
  );

  return (
    <form className="play-card" aria-label="Join a party" onSubmit={submit} noValidate>
      <div className="play-card-head">
        <span className="play-card-icon"><Icon name="join" size={22} /></span>
        <h2>Join a party</h2>
        <p>{where === "online" ? "Enter the code from the host." : "Enter the host’s server address."}</p>
      </div>
      <WhereSwitch label="Where to join" value={where} onChange={(w) => { setWhere(w); setTried(null); }} />
      {where === "online"
        ? serverField("join-relay", "Server", server, setServer, <>
            <UseDefault disabled={!online || server.trim() === online} onClick={() => setServer(online ?? "")} />
            <button type="button" className="btn" aria-label="Paste server" onClick={() => paste(setServer, false)}><Icon name="paste" size={14} />Paste</button>
          </>, "wss://dub.example.net/relay")
        : serverField("join-address", "Server address", address, setAddress,
            <button type="button" className="btn" onClick={() => paste(setAddress, false)}><Icon name="paste" size={14} />Paste</button>, "https://192.168.0.12:6767")}
      {where === "online" && (
        <div>
          <label className="ilb" htmlFor="join-code">Lobby code</label>
          <span className="host-field">
            <input id="join-code" className="fld mono" placeholder="KXR-428" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
              value={code} onChange={(e) => setCode(e.target.value)} onBlur={() => formatted && setCode(formatted)}
              aria-invalid={!!codeMsg || undefined} style={{ letterSpacing: "0.08em" }} />
            <button type="button" className="btn" onClick={() => paste(setCode, true)}><Icon name="paste" size={14} />Paste</button>
          </span>
        </div>
      )}
      <div>
        <label className="ilb" htmlFor="join-name">Name</label>
        <input id="join-name" className="fld" autoComplete="nickname" maxLength={24} value={name} onChange={(e) => setName(e.target.value)}
          aria-invalid={!!nameMsg || undefined} />
      </div>
      {/* The code's row, empty, so the cards keep their height (Jakub, 19 Dec 21:08). */}
      {where === "local" && <div className="play-card-space" aria-hidden="true"><span className="ilb">&nbsp;</span><div className="fld" /></div>}
      <button type="submit" className="btn pri play-card-go" disabled={!ok}>{joining ? "Joining…" : "Join party"}</button>
    </form>
  );
}
