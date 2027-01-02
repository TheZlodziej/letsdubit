import { useState, type CSSProperties, type ReactNode } from "react";
import { PhoneBell, PhoneNotes } from "../../features/notifications/PhoneNotes";
import { t } from "../../language";
import { Icon, type IconName } from "../Icon";
import { FRESH_MS, useFresh } from "./useFresh";
import { kindOf, type Message } from "../StatusBar";

/** How long a big button that became another one takes no taps. */
const CHANGED_MS = 600;

/** Every screen on a phone (DUB-197): Back, the title and the bell on top, the main buttons right above the browser's
 *  address bar, and at most one drawer over it. */
export function PhoneScreen({ title, titleName, back, bellOff = false, messages = [], dock, spread = false, className = "", style, drawer, children }: {
  title: string;
  /** A title that needs more words when it's read out: "Line 3 of 6". It's a heading otherwise. */
  titleName?: string;
  back?: { name: string; go: () => void; disabled?: boolean };
  bellOff?: boolean;
  /** Problems, right above the buttons. */
  messages?: (Message | false | null | undefined)[];
  dock?: ReactNode;
  /** Buttons over the whole width, not one in the middle. */
  spread?: boolean;
  className?: string;
  style?: CSSProperties;
  drawer?: ReactNode;
  children: ReactNode;
}) {
  const [notes, setNotes] = useState(false);
  const fresh = useFresh(FRESH_MS);
  const over = notes ? <PhoneNotes onClose={() => setNotes(false)} /> : drawer;
  const shown = messages.filter((m) => !!m);
  return (
    <div className="ph" style={style} onClickCapture={fresh}>
      <div className={`ph-screen ${className}`} inert={!!over}>
        <header className="ph-top">
          {back ? <button type="button" className="ph-ib" aria-label={back.name} title={back.name} disabled={back.disabled} onClick={back.go}><Icon name="back" size={22} /></button> : <span className="ph-ib" />}
          {titleName ? <span className="ph-title mono" role="img" aria-label={titleName}>{title}</span> : <h1 className="ph-title cut">{title}</h1>}
          <PhoneBell disabled={bellOff} onOpen={() => setNotes(true)} />
        </header>
        {children}
        {shown.length > 0 && (
          <div className="ph-msgs">
            {shown.map((m, i) => {
              const [icon, colour] = kindOf(m.kind);
              return (
                <div key={i} className="ph-msg" data-kind={m.kind} role={m.kind === "err" ? "alert" : "status"}>
                  <span className="row" style={{ color: `var(${colour})` }}><Icon name={icon} size={18} /></span><span className="grow">{m.text}</span>{m.extra}
                </div>
              );
            })}
          </div>
        )}
        {dock && <div className="ph-dock" data-spread={spread || undefined}>{dock}</div>}
      </div>
      {over}
    </div>
  );
}

/** The big round button, with its name under it. */
export function BigButton({ name, caption = name, icon, size = 30, look, disabled, level, onClick, submit }: {
  name: string; caption?: string; icon: IconName; size?: number;
  /** "second": grey, not the next thing to do. "stop": red. */
  look?: "second" | "stop";
  disabled?: boolean;
  /** How loud the microphone is, 0 to 1: a ring around the button. */
  level?: number;
  onClick?: () => void;
  /** The form it sends. */
  submit?: string;
}) {
  const fresh = useFresh(CHANGED_MS, `${name} ${icon}`);
  return (
    <div className="ph-big" data-look={look} onClickCapture={fresh}>
      {level !== undefined && <i aria-hidden="true" style={{ transform: `scale(${1 + 0.28 * Math.min(1, level)})` }} />}
      <button type={submit ? "submit" : "button"} form={submit} aria-label={name} disabled={disabled} onClick={onClick}><Icon name={icon} size={size} /></button>
      <span aria-hidden="true">{caption}</span>
    </div>
  );
}

/** A round button with only an icon. */
export function IconButton({ name, icon, size = 24, className = "", ...rest }: { name: string; icon: IconName; size?: number; className?: string; disabled?: boolean; onClick?: () => void; "aria-pressed"?: boolean; "aria-haspopup"?: "dialog" }) {
  return <button type="button" className={`ph-ib ${className}`} aria-label={name} title={name} {...rest}><Icon name={icon} size={size} /></button>;
}
