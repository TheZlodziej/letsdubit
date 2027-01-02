import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useState } from "react";
import type { ClipboardPort, PlayerView } from "../../ports";
import { Icon } from "../../components/Icon";
import { ColourSquare } from "../../components/Colour";
import { Empty } from "../../components/Empty";
import { StatusBar, errors, message, type Message } from "../../components/StatusBar";
import { ConnectionStatus, connectionOf } from "../../components/ConnectionStatus";
import { MicField } from "./MicPanel";
import { NameField } from "../play/NameField";
import { PersonRow, peopleOf } from "../lobby/LobbyScreen";
import { closesSoon } from "../lobby/closing";
import { LobbyTimer } from "../lobby/LobbyTimer";
import { PartyAddress, useSaid } from "../lobby/PartyAddress";
import { awaitedInLobby } from "../result/awaited";
import type { Downloads } from "../result/useDownloads";
import { overMessage } from "./over";
import { othersAddress } from "../local-server/address";
import { micMessage, type Mic } from "./useMic";
import { isLive } from "./usePlayer";
import { RecordYourLines, clipsMissing } from "./RecordYourLines";
import { t } from "../../language";

const CAST_COLS = { gridTemplateColumns: "24px 48px minmax(0, 1.4fr) 48px minmax(0, 1.4fr) 72px" };

/** A connection problem, shown in the footer's status area instead of "Waiting for …". */
export function problem(view: PlayerView): string | null {
  const host = view.hostName ?? t("common.the_host_first");
  return view.status === "reconnecting" ? t("lobby.reconnecting")
    : view.hostAway ? t("lobby.host_away", { host })
    : null;
}

/** The same with its icon, while the party is on. */
export const problemMessage = (view: PlayerView): Message | null =>
  isLive(view.status) ? message(view.status === "reconnecting" ? "back" : "lost", problem(view)) : null;

/** The clips that came couldn't be kept, mostly because the disk is full, and a way to get them again (DUB-219). */
export const clipsNotKept = (view: PlayerView, again?: () => void): Message | null =>
  view.clipsNotKept ? { kind: "err", text: t(view.clipsNotKept === "disk_full" ? "lobby.clips_not_saved_full" : "lobby.clips_not_saved"),
    action: again && { label: t("common.try_again"), icon: "retry", run: again } } : null;

/** Asked before a player leaves a party that is recording, wherever they leave it. */
export const leaveParty = () => ({ title: t("lobby.leave"), text: t("lobby.leave_text"), yes: t("lobby.leave_yes"), no: t("common.cancel") });

/** H8 Party lobby for a player (DUB-36): the host's cast, read only, and the Party panel; or why the party ended. */
export function PlayerLobby({ view, closesAt, mic, address, clipboard, downloads, onAgain, onUseThis, onLeave, onRename, onRecord, onWantClips, cancelled }: {
  view: PlayerView; mic: Mic;
  /** The project file goes on downloading here (DUB-220). */
  downloads?: Downloads;
  /** Takes the place back from another tab or device (DUB-220). */
  onUseThis?: () => void;
  /** When the server closes the lobby, while no game starts (DUB-196). */
  closesAt?: number | null;
  /** The local server joined, shown in place of a code. */
  address?: string;
  /** To copy the address (DUB-159). */
  clipboard?: ClipboardPort;
  onAgain: () => void; onLeave?: () => void;
  /** A new name in the party (DUB-36). */
  onRename?: (name: string) => void;
  /** Back to Record while the party records (DUB-38). */
  onRecord?: () => void;
  /** Asks for the clips that couldn't be kept (DUB-219). */
  onWantClips?: () => void;
  /** Who cancelled the game you were in. */
  cancelled?: string;
}) {
  const [nameMsg, setNameMsg] = useState("");
  const copied = useSaid();
  const shared = !view.code && address ? othersAddress(address) : null;
  const [leaving, setLeaving] = useState(false);
  // The lobby stays as it was, without what no longer works, and the status bar says why (Jakub, 22 Dec 18:37).
  const over = view.status === "ended";
  const host = view.hostName ?? t("common.the_host");
  // Who plays what (DUB-9), and the clips each of my characters has (DUB-10).
  const roles = view.roles ?? [];
  const have = (name: string, lines: number) => Math.min(view.clips?.find((c) => c.character === name)?.count ?? 0, lines);
  const others = view.people.filter((p) => p.peer !== view.me);
  const { waits, info } = awaitedInLobby(view);
  // The page was opened while the host is away: what the party had comes with them.
  const withHost = !over && view.hostAway && !roles.length && !view.project;
  return (
    <>
      <div className="panes">
        <main className="card lobby-main" aria-label={t("common.cast")}>
          <div className="cast-top">
            <h2 className="h2 grow">{t("common.cast")}</h2>
            {!withHost && <><span>{t("common.project")}</span>
            <span className="b cut">{view.project || t("lobby.not_picked")}</span></>}
          </div>
          <div className="th" style={CAST_COLS}><span className="c-num">#</span><span className="c-mid">{t("common.colour")}</span><span>{t("common.character")}</span><span className="c-num">{t("common.lines")}</span><span>{t("lobby.played_by")}</span><span className="c-num">{view.recording ? t("common.saved") : t("lobby.clips")}</span></div>
          {roles.length === 0
            ? <Empty>{withHost ? t("lobby.back_with_host", { host }) : over ? t("lobby.was_none") : t("lobby.cast_later", { host })}</Empty>
            : roles.map((r, i) => {
                const mine = r.playedBy === view.name;
                return (
                  <div key={r.name + i} className="tr" style={CAST_COLS} data-character={r.name}>
                    <span className="lbl mono c-num">{i + 1}</span>
                    <span className="c-mid"><ColourSquare colour={r.colour} /></span>
                    <span className="b cut">{r.name}</span>
                    <span className="mono c-num">{r.lines}</span>
                    <span className="cut">{mine ? t("common.you") : r.playedBy ?? t("common.original_voice")}</span>
                    <span className="mono c-num" aria-label={!view.recording && mine ? t("lobby.clips_downloaded", { name: r.name }) : undefined}>
                      {view.recording ? (r.playedBy ? `${Math.min(r.kept ?? 0, r.lines)} / ${r.lines}` : "") : mine ? `${have(r.name, r.lines)} / ${r.lines}` : ""}
                    </span>
                  </div>
                );
              })}
        </main>
        <aside className="card lobby-side" aria-label={t("lobby.party")} data-over={over || undefined}>
          <div className="phd"><h2>{t("lobby.party")}</h2>{!over && <LobbyTimer closesAt={closesAt} text={t("lobby.timer_player", { host })} />}{view.code && <ConnectionStatus connection={connectionOf(view)} />}</div>
          <div className="party-me">
            <div>
              <div className="lbl">{view.hostName ? t("lobby.party_of", { name: view.hostName }) : t("lobby.party")}</div>
              <div className="row party-row">
                {shared && clipboard && !over ? <PartyAddress address={shared} clipboard={clipboard} say={copied.say} /> : (
                  <span className="grow">
                    {view.code
                      ? <span className="party-code">{view.code}</span>
                      : <span className="party-address">{shared}</span>}
                  </span>
                )}
                {onLeave && !over && <button type="button" className="btn sq del" aria-label={t("lobby.leave_button")} title={t("lobby.leave_button")} onClick={() => (view.recording ? setLeaving(true) : onLeave())}><Icon name="leave" /></button>}
              </div>
            </div>
          </div>
          <div className="phd people-h"><h2>{t("lobby.people")}</h2><span className="count">{peopleOf(view.people.length + 1)}</span></div>
          <PersonRow name={view.hostName ?? t("common.host")} device="desktop" connected={over ? undefined : !view.hostAway} host />
          {view.people.filter((p) => p.peer === view.me).map((p) => (
            <PersonRow key={p.peer} name={t("common.name_you", { name: p.name })} device={p.device} connected={over ? undefined : p.connected} />
          ))}
          {others.map((p) => (
            <PersonRow key={p.peer} name={p.name} device={p.device} connected={over ? undefined : p.connected} />
          ))}
          {!over && (
            <div className="party-me" data-more>
              <NameField name={view.name} onRename={onRename} error={view.renameError} onError={setNameMsg} />
              <MicField mic={mic} />
            </div>
          )}
        </aside>
      </div>
      <StatusBar messages={[
        ...errors(over ? "" : nameMsg, copied.problem ? copied.text : ""),
        info,
        ...(downloads?.messages ?? []),
        over ? overMessage(view)
          : problemMessage(view) ?? waits ?? message("work", !view.clipsNotKept && (view.recording && clipsMissing(view)) || (view.recording ? t("lobby.recording") : !view.clipsNotKept && t("lobby.waiting_start", { host }))),
        !over && clipsNotKept(view, onWantClips),
        !over && message("warn", closesSoon(view)),
        !over && message("info", cancelled),
        !over && micMessage(mic),
        !over && !!view.recording && roles.length > 0 && !roles.some((r) => r.playedBy === view.name) && message("info", t("progress.no_character")),
        !copied.problem && message("ok", copied.text),
      ]}>
        {/* Back to Record, one button for all my characters (Jakub, 18 Dec 01:01). */}
        {over && view.ended === "replaced" && onUseThis
          ? <button type="button" className="btn pri" onClick={onUseThis}><Icon name="join" />{t("lobby.use_this")}</button>
          : over && <button type="button" className="btn pri" onClick={onAgain}><Icon name="join" />{t("lobby.join_another")}</button>}
        {!over && view.recording && onRecord && <RecordYourLines view={view} onRecord={onRecord} />}
      </StatusBar>
      {leaving && onLeave && !over && (
        <ConfirmDialog kind="warn" title={leaveParty().title} yes={leaveParty().yes} no={leaveParty().no} onNo={() => setLeaving(false)} onYes={() => { setLeaving(false); onLeave(); }}>
          {leaveParty().text}
        </ConfirmDialog>
      )}
    </>
  );
}
