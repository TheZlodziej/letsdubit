import { useRef, type ReactNode } from "react";
import { Field, FieldButton } from "../../components/Field";
import { Glow } from "../../components/Glow";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { micMessage, type Mic } from "../player";
import { UseDefault } from "../../components/UseDefault";
import { WhereSwitch } from "../../components/WhereSwitch";
import { hostBeforePort, splitAddress } from "../local-server/address";
import { MicField } from "../player/MicPanel";
import { PhoneJoin } from "./PhoneJoin";
import { useRefused } from "./useRefused";
import { useJoin, type JoinForm, type JoinProps } from "./useJoin";
import { t } from "../../language";

/** The browser's Join a party: lobby code, name, microphone. The desktop app joins from Play's Join card (DUB-36); a phone
 *  has PhoneJoin (DUB-197). What is typed stays when a tablet is turned from one to the other (DUB-213). */
export function JoinScreen({ mic, phone = false, look = (_, view) => view, ...props }: JoinProps & { mic: Mic; phone?: boolean; /** Draws what is around it. */ look?: (phone: boolean, view: ReactNode) => ReactNode }) {
  const form = useJoin(props, phone || mic.state === "allowed");
  return look(phone, phone ? <PhoneJoin form={form} /> : <WideJoin form={form} mic={mic} />);
}

function WideJoin({ form, mic }: { form: JoinForm; mic: Mic }) {
  const { lobby, field, where, pickWhere, typed, needCode, address, setAddress, usual, isUsual, addressErr, name, setName, joining, ok, submit, paste, addressMsg, serverMsg, unreachable, codeMsg, nameMsg, openApp, appMsg } = form;
  const portField = useRef<HTMLInputElement>(null);
  const box = useRefused(joining, addressMsg ? "join-host" : codeMsg ? "code" : nameMsg && "name");

  /** A whole address fills both fields. Typed key by key, its colon goes on to the port (DUB-116). */
  function typeHost(raw: string) {
    const host = hostBeforePort(raw);
    setAddress(splitAddress(raw) ?? { ...address, host: host ?? raw });
    if (!host) return;
    portField.current?.focus();
    portField.current?.select();
  }

  return (
    <main className="main">
      <Glow />
      <div className="join">
      <form ref={box} className="card join-card" aria-labelledby="join-h" onSubmit={submit}>
        <h1 id="join-h" className="h1">{t("join.title")}</h1>
        {!field && <WhereSwitch label={t("join.where")} value={where} onChange={pickWhere} />}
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
            enterKeyHint="next" required value={lobby.code} onChange={(e) => lobby.type(e.target.value)} onBlur={lobby.leave}
            aria-invalid={!!codeMsg || undefined} onClear={() => lobby.type("")} actions={<FieldButton icon="paste" label={t("join.paste_code")} onClick={() => void paste(lobby.paste)} />} />
        </div>}
        <div>
          <label className="ilb" htmlFor="name">{t("join.name")}</label>
          <input id="name" className="fld" name="nickname" autoComplete="nickname" enterKeyHint="go" required maxLength={24}
            value={name} onChange={(e) => setName(e.target.value)}
            aria-invalid={!!nameMsg || undefined} />
        </div>
        <MicField mic={mic} />
        <button type="submit" className="btn pri" disabled={!ok}>{t("join.go")}</button>
        {openApp && <button type="button" className="btn" onClick={openApp}>{t("join.open_app")}</button>}
      </form>
      </div>
      <StatusBar messages={joining ? [message("work", t("join.joining"))] : [...errors(addressMsg, serverMsg, codeMsg, nameMsg), unreachable, micMessage(mic), message("info", appMsg)]} />
    </main>
  );
}
