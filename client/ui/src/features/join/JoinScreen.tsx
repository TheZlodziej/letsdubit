import { useRef, useState, type FormEvent } from "react";
import type { PageAddress, PlayerView } from "../../ports";
import { Field, FieldButton } from "../../components/Field";
import { Glow } from "../../components/Glow";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { checkName, checkRelay, nameMessage, partyMessage } from "../profile/rules";
import type { Mic } from "../player";
import { UseDefault } from "../../components/UseDefault";
import { WhereSwitch, type Where } from "../../components/WhereSwitch";
import { DEFAULT_PORT, browserUrl, hostBeforePort, hostError, isIp, portError, splitAddress } from "../local-server/address";
import { MicField } from "../player/MicPanel";
import { useLobbyCode } from "./useLobbyCode";
import { t } from "../../language";

interface Props {
  code: string;
  name: string;
  /** The last try, to say why it failed. */
  view: PlayerView;
  mic: Mic;
  /** Browser opened with ?server=… (DUB-31): the address filled in; with no code it is a local server's party. */
  local?: string;
  /** The page's address: a local server's own page starts on Local with it (DUB-36). */
  page?: PageAddress;
  /** The local server joined last. */
  last?: string | null;
  onJoin: (code: string, name: string, server?: string) => void;
}

/** The browser's Join a party: lobby code, name, microphone. The desktop app joins from Play's Join card (DUB-36). */
export function JoinScreen({ code: initialCode, name: initialName, view, mic, local, page, last, onJoin }: Props) {
  const lobby = useLobbyCode(initialCode);
  const { code, formatted } = lobby;
  // Opened on a local server's party, the page joins it as it is: no field to show (DUB-31; Jakub, 18 Dec 04:22).
  const field = local !== undefined;
  // The page of a local server knows its address; elsewhere the player types the host's (Jakub, 19 Dec 20:12).
  const own = !!page && isIp(page.hostname);
  const usual = own ? { host: page.hostname, port: page.port || DEFAULT_PORT } : { host: "192.168.", port: DEFAULT_PORT };
  const [where, setWhere] = useState<Where>(own && !initialCode ? "local" : "online");
  const [address, setAddress] = useState(() => (own ? null : splitAddress(last ?? "")) ?? usual);
  const portField = useRef<HTMLInputElement>(null);
  const typed = !field && where === "local";
  const isUsual = address.host === usual.host && address.port === usual.port;
  const addressErr = typed ? hostError(address.host.trim()) ?? portError(address.port) : null;
  const needCode = !typed && !(field && !initialCode);
  const server = typed ? browserUrl(address.host.trim(), address.port.trim()) : local;
  const serverErr = addressErr ?? (field ? checkRelay(server!) : null);
  const [name, setName] = useState(initialName);
  const [tried, setTried] = useState<{ code: string; name: string } | null>(null);
  const nameErr = checkName(name);
  const joining = view.status === "connecting";
  const ok = (!needCode || !!formatted) && !nameErr && !serverErr && mic.state === "allowed" && !joining;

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
  const serverMsg = tried && view.status === "unreachable" ? t("join.unreachable")
    : failed === "removed" ? partyMessage.removed
    : failed === "outdated" ? partyMessage.outdated
    : failed === "too_many" ? partyMessage.tooMany
    : "";

  /** A whole address fills both fields. Typed key by key, its colon goes on to the port (DUB-116). */
  function typeHost(raw: string) {
    const host = hostBeforePort(raw);
    setAddress(splitAddress(raw) ?? { ...address, host: host ?? raw });
    if (!host) return;
    portField.current?.focus();
    portField.current?.select();
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setTried({ code, name });
    onJoin(needCode ? formatted! : "", name.trim(), server?.trim());
  }

  async function paste() {
    try {
      lobby.paste(await navigator.clipboard.readText());
    } catch { /* not allowed: the player can type it */ }
  }

  return (
    <main className="main">
      <Glow />
      <div className="join">
      <form className="card join-card" aria-labelledby="join-h" onSubmit={submit}>
        <h1 id="join-h" className="h1">{t("join.title")}</h1>
        {!field && <WhereSwitch label={t("join.where")} value={where} onChange={(w) => { setWhere(w); setTried(null); }} />}
        {typed && <div>
          <label className="ilb" htmlFor="join-host">{t("join.address")}</label>
          <span className="fld fld-mask mono" aria-invalid={(!!addressErr && !isUsual) || undefined}>
              <input id="join-host" className="fld-host" style={{ width: `calc(${Math.max(address.host.length, 1)}ch + 3px)` }} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={address.host}
                onChange={(e) => typeHost(e.target.value)} />
              <span className="fld-pre">:</span>
              <input ref={portField} aria-label={t("join.port")} inputMode="numeric" autoComplete="off" value={address.port}
                onChange={(e) => setAddress({ ...address, port: e.target.value })} />
              <UseDefault disabled={isUsual} onClick={() => setAddress(usual)} />
          </span>
        </div>}
        {needCode && <div>
          <label className="ilb" htmlFor="code">{t("join.code")}</label>
          <Field id="code" mono placeholder="KXR-428" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
            enterKeyHint="next" required value={code} onChange={(e) => lobby.type(e.target.value)} onBlur={lobby.leave}
            aria-invalid={!!codeMsg || undefined} onClear={() => lobby.type("")} actions={<FieldButton icon="paste" label={t("join.paste_code")} onClick={paste} />} />
        </div>}
        <div>
          <label className="ilb" htmlFor="name">{t("join.name")}</label>
          <input id="name" className="fld" name="nickname" autoComplete="nickname" enterKeyHint="go" required maxLength={24}
            value={name} onChange={(e) => setName(e.target.value)}
            aria-invalid={!!nameMsg || undefined} />
        </div>
        <MicField mic={mic} />
        <button type="submit" className="btn pri" disabled={!ok}>{t("join.go")}</button>
      </form>
      </div>
      <StatusBar messages={joining ? [message("work", t("join.joining"))] : errors(addressMsg, serverMsg, codeMsg, nameMsg)} />
    </main>
  );
}
