// A player's lobby on a phone (DUB-197): who is waited for and the cast; Settings has the party, the people and the
// microphone. Once recording is on, Record your lines takes its place.
import { useState } from "react";
import type { ClipboardPort, PlayerView } from "../../ports";
import { ColourSquare } from "../../components/Colour";
import { ConnectionStatus, connectionOf } from "../../components/ConnectionStatus";
import { DeviceIcon } from "../../components/DeviceIcon";
import { Empty } from "../../components/Empty";
import { Icon } from "../../components/Icon";
import { BigButton, PhoneScreen } from "../../components/phone/PhoneScreen";
import { Drawer } from "../../components/phone/Drawer";
import { Scroll } from "../../components/phone/Scroll";
import { Status } from "../../components/Status";
import { errors, kindOf, message } from "../../components/StatusBar";
import { othersAddress } from "../local-server/address";
import { peopleOf } from "../lobby/LobbyScreen";
import { LobbyTimer } from "../lobby/LobbyTimer";
import { PartyAddress, useSaid } from "../lobby/PartyAddress";
import { closesSoon } from "../lobby/closing";
import { CANCELLED, CONNECTIONS } from "../notifications/partyNotes";
import { NameField } from "../play/NameField";
import { partyMessage } from "../profile/rules";
import { PhoneMic } from "./MicPanel";
import { clipsNotKept, leaveParty, problemMessage } from "./PlayerLobby";
import { awaitedInLobby } from "../result/awaited";
import type { Downloads } from "../result/useDownloads";
import { overMessage } from "./over";
import { clipsMissing } from "./RecordYourLines";
import { micMessage, type Mic } from "./useMic";
import { useMicMessages } from "./useMicMessages";
import type { PageLink } from "../join/partyLink";
import { t } from "../../language";

interface Props {
  view: PlayerView; mic: Mic; closesAt?: number | null; address?: string; clipboard?: ClipboardPort; link?: PageLink;
  downloads?: Downloads; onUseThis?: () => void;
  onAgain: () => void; onLeave: () => void; onRename?: (name: string) => void; onRecord: () => void;
  onWantClips?: () => void;
}

export function PhoneLobby({ view, closesAt, mic, address, clipboard, link, downloads, onAgain, onUseThis, onLeave, onRename, onRecord, onWantClips }: Props) {
  const micSays = useMicMessages({ ...mic, browser: mic.port?.browser }, { link });
  const [drawer, setDrawer] = useState<"settings" | "leave" | null>(null);
  // Settings can close with a name just typed: why it was refused shows here then.
  const [asked, setAsked] = useState<string | null>(null);
  const over = view.status === "ended", recording = !!view.recording && !over;
  const host = view.hostName ?? t("common.the_host");
  const roles = view.roles ?? [];
  const mine = roles.filter((r) => r.playedBy === view.name);
  const lines = mine.reduce((n, r) => n + r.lines, 0);
  const have = mine.reduce((n, r) => n + Math.min(view.clips?.find((c) => c.character === r.name)?.count ?? 0, r.lines), 0);
  const waiting = clipsMissing(view);
  const { waits, info } = awaitedInLobby(view);
  // The page was opened while the host is away: what the party had comes with them.
  const withHost = !over && view.hostAway && !roles.length && !view.project;
  const state = over
    ? overMessage(view)!
    : problemMessage(view) ?? waits ?? message("work", recording ? waiting || t("lobby.recording") : t("lobby.waiting_start", { host }))!;
  const [icon, colour] = kindOf(state.kind);
  const refused = asked === null ? "" : view.renameError === "name_taken" ? partyMessage.taken(asked) : view.renameError === "name_invalid" ? partyMessage.nameLength : "";
  const settings = drawer === "settings" && !over && !recording;
  return (
    <PhoneScreen className="ph-side ph-lobby" title={view.hostName ? t("lobby.party_of", { name: view.hostName }) : t("lobby.party")}
      back={over ? undefined : { name: t("lobby.leave_button"), go: () => (recording ? setDrawer("leave") : onLeave()) }}
      told={over ? [...CANCELLED, ...CONNECTIONS] : CANCELLED} messages={over ? [] : [
        !recording && view.cancelled && message("info", t("notes.cancelled", { host: view.hostName ?? t("common.the_host_first") })),
        info, ...(downloads?.messages ?? []),
        ...micSays.messages,
        ...errors(refused),
        clipsNotKept(view, onWantClips),
        message("warn", closesSoon(view)),
        micMessage(mic),
        recording && roles.length > 0 && !mine.length && message("info", t("progress.no_character")),
      ]}
      dock={over ? (view.ended === "replaced" && onUseThis ? <BigButton name={t("lobby.use_this")} icon="join" onClick={onUseThis} /> : <BigButton name={t("lobby.join_another")} icon="join" onClick={onAgain} />)
        : !recording ? <BigButton name={t("nav.settings")} icon="settings" look="second" onClick={() => { setAsked(null); setDrawer("settings"); }} />
        : mine.length > 0 && <BigButton name={t("common.record_your_lines")} icon="forward" size={34} disabled={!!waiting} onClick={onRecord} />}
      drawer={settings
        ? <SettingsDrawer view={view} mic={mic} address={address} clipboard={clipboard} onRename={onRename && ((n) => { setAsked(n); onRename(n); })} onClose={() => setDrawer(null)} />
        : drawer === "leave" && !over && (
          <Drawer role="alertdialog" label={leaveParty().title} onClose={() => setDrawer(null)}>
            <h2 className="h2">{leaveParty().title}</h2>
            <p className="ph-ask">{leaveParty().text}</p>
            <div className="ph-pair"><button type="button" className="btn" onClick={() => setDrawer(null)}>{leaveParty().no}</button><button type="button" className="btn del" onClick={onLeave}>{leaveParty().yes}</button></div>
          </Drawer>
        )}>
      <section className="ph-sum">
        <p role="status">{state.kind !== "work" && <span className="row" style={{ color: `var(${colour})` }}><Icon name={icon} size={20} /></span>}<span>{state.text}</span></p>
        {!over && !recording && (lines > 0 || closesAt) && (
          <div className="ph-sum-row">
            {lines > 0 && <><progress max={lines} value={have} data-state={have >= lines ? "done" : undefined} aria-label={t("lobby.clips")} /><span>{t("lobby.clips_have", { have, lines })}</span></>}
            <span className="grow" /><LobbyTimer closesAt={closesAt} text={t("lobby.timer_player", { host })} />
          </div>
        )}
      </section>
      <Scroll className="ph-list">
        <div className="ph-list-h"><h2 className="h2 grow">{t("common.cast")}</h2>{!withHost && <span className="ph-soft cut">{view.project || t("lobby.not_picked")}</span>}</div>
        {roles.length === 0 && <Empty icon="users">{withHost ? t("lobby.back_with_host", { host }) : over ? t("lobby.was_none") : t("lobby.cast_later", { host })}</Empty>}
        {roles.map((r, i) => {
          const me = r.playedBy === view.name;
          return (
            <div key={r.name + i} className="ph-person" data-mine={me || undefined} data-character={r.name}>
              <ColourSquare colour={r.colour} />
              <span className="grow"><span className="b cut">{r.name}</span><span className="ph-soft cut">{me ? t("common.you") : r.playedBy ?? t("common.original_voice")}</span></span>
              {r.playedBy && <span>{view.recording ? <><span className="mono">{Math.min(r.kept ?? 0, r.lines)} / {r.lines}</span> {t("progress.total_saved")}</> : t("notes.n_lines", { n: r.lines })}</span>}
            </div>
          );
        })}
      </Scroll>
    </PhoneScreen>
  );
}

function SettingsDrawer({ view, mic, address, clipboard, onRename, onClose }: Pick<Props, "view" | "mic" | "address" | "clipboard" | "onRename"> & { onClose: () => void }) {
  const [nameMsg, setNameMsg] = useState("");
  const copied = useSaid();
  const shared = !view.code && address ? othersAddress(address) : null;
  const me = view.people.find((p) => p.peer === view.me);
  return (
    <Drawer label={t("nav.settings")} className="ph-parts" onClose={onClose}>
      <section>
        <div className="ph-party"><span className="ph-soft grow">{view.hostName ? t("lobby.party_of", { name: view.hostName }) : t("lobby.party")}</span><ConnectionStatus connection={connectionOf(view)} /></div>
        <div className="row">{shared && clipboard ? <PartyAddress address={shared} clipboard={clipboard} say={copied.say} /> : <span className="party-code">{view.code || shared}</span>}</div>
        {copied.text && <p role="status" className={copied.problem ? "err" : "ph-soft"}>{copied.text}</p>}
      </section>
      <section>
        <div className="ph-list-h"><h2 className="h2 grow">{t("lobby.people")}</h2><span className="mono ph-soft">{peopleOf(view.people.length + 1)}</span></div>
        <div className="ph-person"><DeviceIcon device="desktop" /><span className="b cut grow">{view.hostName ?? t("common.host")}</span><span className="ph-soft">{t("common.host")}</span><Status is={view.hostAway ? "disconnected" : "connected"} iconOnly /></div>
        <div className="ph-person"><DeviceIcon device={me?.device ?? "browser"} /><span className="grow"><NameField inRow name={view.name} onRename={onRename} error={view.renameError} onError={setNameMsg} /></span>
          <span className="ph-soft">{t("common.you")}</span><Status is={me && !me.connected ? "disconnected" : "connected"} iconOnly /></div>
        {nameMsg && <p role="alert" className="err">{nameMsg}</p>}
        {view.people.filter((p) => p.peer !== view.me).map((p) => (
          <div key={p.peer} className="ph-person"><DeviceIcon device={p.device} /><span className="b cut grow">{p.name}</span><Status is={p.connected ? "connected" : "disconnected"} iconOnly /></div>
        ))}
      </section>
      <section><PhoneMic mic={mic} /></section>
    </Drawer>
  );
}
