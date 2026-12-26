import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { ClipboardPort, LobbyView, PlayerView, Profile } from "../../ports";
import { Icon } from "../../components/Icon";
import { Field, FieldButton } from "../../components/Field";
import { Glow } from "../../components/Glow";
import { StatusBar, errors } from "../../components/StatusBar";
import { UseDefault } from "../../components/UseDefault";
import { WhereSwitch, type Where } from "../../components/WhereSwitch";
export type { Where };
import { checkName, checkRelay, checkWeb, nameMessage, partyMessage, relayMessage, webMessage } from "../profile/rules";
import { useLobbyCode } from "../join/useLobbyCode";
import { joinUrl, plainAddress, portError } from "../local-server/address";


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
  onHost: (relayUrl: string) => void;
  /** Keeps the Online server and browser link base in the profile. */
  onRelay: (relayUrl: string, webUrl: string) => void;
  /** Join a party: the last try, the server to start with, and the build's online server. */
  player?: PlayerView;
  join?: { initial: string; online: string | null };
  onJoin?: (code: string, name: string, server: string) => void;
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
      <h1 id="play-h" className="sr">Play</h1>
      <div className="play-main">
        <div className="play-cards">
          <HostCard {...props} onError={setHostErrors} />
          {props.onJoin && <JoinCard {...props} onError={setJoinErrors} />}
          {props.onSolo && (
            <section className="play-card" aria-label="Singleplayer">
              <div className="play-card-head">
                <Icon name="person" size={28} />
                <h2 className="h2">Singleplayer</h2>
                <p>Voice every character yourself.</p>
              </div>
              <div className="play-card-art" aria-hidden="true"><Icon name="projects" size={96} /></div>
              <button type="button" className="btn pri play-card-go" onClick={props.onSolo}>Start singleplayer</button>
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

function HostCard({ profile, hostWhere: where, onHostWhere, defaultRelay, defaultWeb, here, port, onPort, onHostLocal, hostView, hostTried, onHost, onRelay, onError }: Props & Says) {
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
  const relayErr = relay.trim() === "" ? null : checkRelay(relay);
  const webErr = checkWeb(web);
  const portErr = portError(port);
  // Why the local server didn't start, until the port changes or the next try.
  const [problem, setProblem] = useState("");
  const [starting, setStarting] = useState(false);
  const canHost = where === "local" ? !!onHostLocal && !portErr && !starting : relay.trim() !== "" && !relayErr && !webErr;
  // Why the last try failed, shown until you host again or fill in another server.
  const same = where === "local" || !hostTried || hostTried === relay.trim();
  const unreachable = same && hostView?.status === "unreachable";
  const failed = unreachable ? partyMessage.unreachable
    : same && hostView?.status === "taken" ? "This server already has a party."
    : same && hostView?.status === "outdated" ? "This server runs another version of Let's dub it! Update the app."
    : hostView?.status === "closed" ? "The lobby closed. Host a new party."
    : "";
  const error = where === "local" ? lines(portErr ?? "", problem || failed) : lines(relayErr ? relayMessage[relayErr] : failed, webErr ? webMessage[webErr] : "");
  useEffect(() => onError(error), [onError, error]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!canHost) return;
    if (where === "local") {
      setProblem("");
      setStarting(true);
      onHostLocal!().catch((x) => setProblem(String(x))).finally(() => setStarting(false));
      return;
    }
    const r = relay.trim(), w = web.trim().replace(/\/+$/, "");
    if (r !== profile.relayUrl || w !== profile.webUrl) onRelay(r, w);
    onHost(r);
  }

  return (
    <form className="play-card" aria-label="Host a party" onSubmit={submit}>
      <div className="play-card-head">
        <Icon name="users" size={28} />
        <h2 className="h2">Host a party</h2>
        <p>{where === "online" ? "Get a code for your friends." : "Share your server address with your friends."}</p>
      </div>
      <WhereSwitch label="Where to host" value={where} onChange={onHostWhere} />
      {where === "online" && (
        <>
          <div>
            <label className="ilb" htmlFor="host-relay">Server</label>
            <Field id="host-relay" mono autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay}
              placeholder="wss://dub.example.net/relay" aria-invalid={!!relayErr || unreachable || undefined}
              onChange={(e) => setRelay(e.target.value)}
              actions={<UseDefault disabled={!fallback || relay.trim() === fallback} onClick={() => setRelay(fallback)} />} />
          </div>
          <div>
            <label className="ilb" htmlFor="host-base">Browser link base</label>
            <Field id="host-base" mono autoCorrect="off" autoCapitalize="none" spellCheck={false} value={web}
              placeholder="https://dub.example.net" aria-invalid={!!webErr || undefined} onChange={(e) => setWeb(e.target.value)}
              actions={<UseDefault disabled={webDefault === null || web.trim() === webDefault} onClick={() => setWeb(webDefault ?? "")} />} />
          </div>
        </>
      )}
      {where === "local" && (
        <div>
          <label className="ilb" htmlFor="host-port">Server address</label>
          <span className="fld fld-mask mono" aria-invalid={!!portErr || !!problem || undefined}>
            <span className="fld-pre">{here ?? "127.0.0.1"}:</span>
            <input id="host-port" aria-label="Port" inputMode="numeric" autoComplete="off" spellCheck={false} value={port} disabled={starting}
              aria-invalid={!!portErr || !!problem || undefined} onChange={(e) => { onPort(e.target.value); setProblem(""); }} />
          </span>
        </div>
      )}
      <button type="submit" className="btn pri play-card-go" disabled={!canHost}>Host party</button>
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
  const [address, setAddress] = useState(savedLocal ? plainAddress(saved) : "");
  const lobby = useLobbyCode();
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
  const unreachable = !!tried && view?.status === "unreachable" && tried.server === target.trim();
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
  const serverMsg = serverErr ? relayMessage[serverErr] : unreachable ? (view?.error === "not_encrypted" ? partyMessage.notEncrypted : partyMessage.unreachable) : "";
  const outdated = view?.status === "refused" && view.error === "outdated" ? partyMessage.outdated : "";
  const removed = failed === "removed" ? partyMessage.removed : "";
  const error = lines(serverMsg, addressMsg, codeMsg, nameMsg, removed, outdated);
  useEffect(() => onError(error), [onError, error]);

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
    <form className="play-card" aria-label="Join a party" onSubmit={submit} noValidate>
      <div className="play-card-head">
        <Icon name="join" size={28} />
        <h2 className="h2">Join a party</h2>
        <p>{where === "online" ? "Enter the code from the host." : "Enter the host’s server address."}</p>
      </div>
      <WhereSwitch label="Where to join" value={where} onChange={(w) => { setWhere(w); setTried(null); }} />
      {where === "online"
        ? serverField("join-relay", "Server", server, setServer, <>
            <UseDefault disabled={!online || server.trim() === online} onClick={() => setServer(online ?? "")} />
            <FieldButton icon="paste" label="Paste server" onClick={() => paste(setServer)} />
          </>, "wss://dub.example.net/relay")
        : serverField("join-address", "Server address", address, setAddress,
            <FieldButton icon="paste" label="Paste address" onClick={() => paste(setAddress)} />, "192.168.0.12:6767")}
      {where === "online" && (
        <div>
          <label className="ilb" htmlFor="join-code">Lobby code</label>
          <Field id="join-code" mono placeholder="KXR-428" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
            value={code} onChange={(e) => lobby.type(e.target.value)} onBlur={lobby.leave} aria-invalid={!!codeMsg || undefined}
            onClear={() => lobby.type("")} actions={<FieldButton icon="paste" label="Paste code" onClick={() => paste(lobby.paste)} />} />
        </div>
      )}
      <div>
        <label className="ilb" htmlFor="join-name">Name</label>
        <input id="join-name" className="fld" autoComplete="nickname" maxLength={24} value={name} onChange={(e) => setName(e.target.value)}
          aria-invalid={!!nameMsg || undefined} />
      </div>
      <button type="submit" className="btn pri play-card-go" disabled={!ok}>{joining ? "Joining…" : "Join party"}</button>
    </form>
  );
}
