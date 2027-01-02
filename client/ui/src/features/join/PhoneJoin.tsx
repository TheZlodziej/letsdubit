// Join a party on a phone (DUB-197): no microphone here, it is set up in the lobby (Jakub, 27 Dec: "remove this from this
// screen, you can set up mic in next screen anyway").
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { FieldButton } from "../../components/Field";
import { BigButton, PhoneScreen } from "../../components/phone/PhoneScreen";
import { Scroll } from "../../components/phone/Scroll";
import { errors, message } from "../../components/StatusBar";
import { UseDefault } from "../../components/UseDefault";
import { WhereSwitch } from "../../components/WhereSwitch";
import { DEFAULT_PORT, splitAddress } from "../local-server/address";
import type { JoinForm } from "./useJoin";
import { t } from "../../language";

const FORM = "phone-join";

export function PhoneJoin({ form }: { form: JoinForm }) {
  const { lobby, field, where, pickWhere, typed, needCode, address, setAddress, usual, isUsual, addressErr, name, setName, joining, ok, submit, paste, addressMsg, serverMsg, unreachable, codeMsg, nameMsg, openApp, appMsg } = form;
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
  // The keyboard's Next goes to Name; its Go closes it, so a reason isn't behind it (DUB-216).
  const nameField = useRef<HTMLInputElement>(null);
  const onEnter = (then: (e: KeyboardEvent<HTMLInputElement>) => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    then(e);
  };
  const next = onEnter(() => nameField.current?.focus());
  const go = onEnter((e) => { e.currentTarget.blur(); submit(e); });
  // A message takes room on a low page: the field it is about stays in view.
  const list = useRef<HTMLFormElement>(null);
  const said = problems.join();
  useEffect(() => {
    const at = document.activeElement;
    if (said && at instanceof HTMLInputElement && list.current?.contains(at)) at.scrollIntoView?.({ block: "nearest" });
  }, [said]);
  return (
    <PhoneScreen className="ph-side ph-join" title={t("join.title")} messages={joining ? [] : [...errors(...problems), unreachable, message("info", appMsg)]}
      dock={<BigButton name={joining ? t("join.joining") : t("join.go")} icon={joining ? "working" : "join"} disabled={!ok} submit={FORM} />}>
      <Scroll className="ph-list">
        <form ref={list} id={FORM} onSubmit={submit}>
          {!field && <WhereSwitch icons label={t("join.where")} value={where} onChange={pickWhere} />}
          {typed && <div>
            <label htmlFor="join-host">{t("join.address")}</label>
            <span className="fld fld-mask mono" aria-invalid={(!!addressMsg && left) || undefined}>
              <input id="join-host" placeholder="192.168.0.12:6767" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="next" value={host}
                onChange={(e) => { setLeft(false); type(e.target.value); }} onBlur={() => setLeft(true)} onKeyDown={next} />
              <UseDefault disabled={isUsual} onClick={() => { setAddress(usual); setHost(whole(usual)); }} />
              <FieldButton icon="paste" label={t("join.paste_address")} onClick={() => void paste((text) => type(text.trim()))} />
            </span>
          </div>}
          {needCode && <div>
            <label htmlFor="code">{t("join.code")}</label>
            <span className="fld fld-mask mono ph-code-field" aria-invalid={!!codeMsg || undefined}>
              <input id="code" placeholder="KXR-428" autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="next" required value={lobby.code}
                onChange={(e) => lobby.type(e.target.value)} onBlur={lobby.leave} onKeyDown={next} />
              <FieldButton icon="paste" label={t("join.paste_code")} onClick={() => void paste(lobby.paste)} />
            </span>
          </div>}
          <div>
            <label htmlFor="name">{t("join.name")}</label>
            <input ref={nameField} id="name" onKeyDown={go} className="fld" name="nickname" autoComplete="nickname" enterKeyHint="go" required maxLength={24} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!nameMsg || undefined} />
          </div>
          {openApp && <div><button type="button" className="btn" onClick={openApp}>{t("join.open_app")}</button></div>}
        </form>
      </Scroll>
    </PhoneScreen>
  );
}
