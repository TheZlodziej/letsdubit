// Join a party on a phone (DUB-197): no microphone here, it is set up in the lobby (Jakub, 27 Dec: "remove this from this
// screen, you can set up mic in next screen anyway").
import { useState } from "react";
import { FieldButton } from "../../components/Field";
import { BigButton, PhoneScreen } from "../../components/phone/PhoneScreen";
import { Scroll } from "../../components/phone/Scroll";
import { errors, message } from "../../components/StatusBar";
import { UseDefault } from "../../components/UseDefault";
import { WhereSwitch } from "../../components/WhereSwitch";
import { DEFAULT_PORT, splitAddress } from "../local-server/address";
import { useJoin, type JoinProps } from "./useJoin";
import { t } from "../../language";

const FORM = "phone-join";

export function PhoneJoin(props: JoinProps) {
  const { lobby, field, where, pickWhere, typed, needCode, address, setAddress, usual, isUsual, addressErr, name, setName, joining, ok, submit, paste, addressMsg, serverMsg, codeMsg, nameMsg, openApp, appMsg } = useJoin(props);
  // One field, as in the desktop app: the port is only there once it's typed, or known.
  const whole = (a: typeof address) => (a.host.endsWith(".") ? a.host : `${a.host}:${a.port}`);
  const [host, setHost] = useState(() => whole(address));
  const type = (text: string) => {
    setHost(text);
    const bare = text.trim().replace(/:$/, "");
    setAddress(splitAddress(text) ?? { host: bare, port: DEFAULT_PORT });
  };
  // An address half typed isn't wrong yet.
  const [left, setLeft] = useState(true);
  const problems = [addressErr && !left ? "" : addressMsg, serverMsg, codeMsg, nameMsg];
  return (
    <PhoneScreen className="ph-side ph-join" title={t("join.title")} messages={joining ? [] : [...errors(...problems), message("info", appMsg)]}
      dock={<BigButton name={joining ? t("join.joining") : t("join.go")} icon={joining ? "working" : "join"} disabled={!ok} submit={FORM} />}>
      <Scroll className="ph-list">
        <form id={FORM} onSubmit={submit}>
          {!field && <WhereSwitch icons label={t("join.where")} value={where} onChange={pickWhere} />}
          {typed && <div>
            <label htmlFor="join-host">{t("join.address")}</label>
            <span className="fld fld-mask mono" aria-invalid={(!!addressMsg && left) || undefined}>
              <input id="join-host" placeholder="192.168.0.12:6767" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="next" value={host}
                onChange={(e) => { setLeft(false); type(e.target.value); }} onBlur={() => setLeft(true)} />
              <UseDefault disabled={isUsual} onClick={() => { setAddress(usual); setHost(whole(usual)); }} />
              <FieldButton icon="paste" label={t("join.paste_address")} onClick={() => void paste((text) => type(text.trim()))} />
            </span>
          </div>}
          {needCode && <div>
            <label htmlFor="code">{t("join.code")}</label>
            <span className="fld fld-mask mono ph-code-field" aria-invalid={!!codeMsg || undefined}>
              <input id="code" placeholder="KXR-428" autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="next" required value={lobby.code}
                onChange={(e) => lobby.type(e.target.value)} onBlur={lobby.leave} />
              <FieldButton icon="paste" label={t("join.paste_code")} onClick={() => void paste(lobby.paste)} />
            </span>
          </div>}
          <div>
            <label htmlFor="name">{t("join.name")}</label>
            <input id="name" className="fld" name="nickname" autoComplete="nickname" enterKeyHint="go" required maxLength={24} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!nameMsg || undefined} />
          </div>
          {openApp && <div><button type="button" className="btn" onClick={openApp}>{t("join.open_app")}</button></div>}
        </form>
      </Scroll>
    </PhoneScreen>
  );
}
