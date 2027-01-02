// A player's Progress on a phone (DUB-197): what is next, everyone's characters, and the way to Record.
import { useState } from "react";
import type { PlayerView } from "../../ports";
import { ColourSquare } from "../../components/Colour";
import { Icon } from "../../components/Icon";
import { BigButton, IconButton, PhoneScreen } from "../../components/phone/PhoneScreen";
import { Scroll } from "../../components/phone/Scroll";
import { Status } from "../../components/Status";
import { kindOf, message, type Message } from "../../components/StatusBar";
import { clipsMissing } from "../player/RecordYourLines";
import { problem } from "../player/PlayerLobby";
import { PartyTakesPlayer } from "../record/TakesPlayer";
import type { PartySource } from "../record/usePartyLines";
import { rowsOf } from "./PlayerProgress";
import { allSaved, progressTotal, statusOf, whatNext } from "./ProgressTable";
import { CONNECTIONS } from "../notifications/partyNotes";
import { t } from "../../language";

export function PhoneProgress({ view, own, onRecord, onBack }: { view: PlayerView; own?: PartySource; onRecord: () => void; onBack: () => void }) {
  const rows = rowsOf(view);
  const [kept, of] = progressTotal(rows);
  const mine = rows.filter((r) => r.mine);
  const left = mine.reduce((n, r) => n + r.of - r.kept, 0);
  const wrong = problem(view), waiting = clipsMissing(view);
  const next = wrong ? [message(view.status === "reconnecting" ? "back" : "lost", wrong)]
    : waiting ? [message("work", waiting)]
    : [...whatNext(rows, view.hostName ?? t("common.the_host")), left > 0 && message("work", t("progress.lines_left", { n: left }))];
  const allDone = allSaved(rows);
  const [watching, setWatching] = useState(false);
  const play = () => setWatching(true), saved = mine.some((r) => r.kept > 0);
  // The big button is what is next: once all your lines are saved, your takes (Jakub, 1 Jan).
  const done = !!own && mine.length > 0 && left === 0;
  if (watching && own) return <PartyTakesPlayer phone source={own} onClose={() => setWatching(false)} />;
  return (
    <PhoneScreen className="ph-side" title={t("nav.progress")} told={CONNECTIONS} back={{ name: t("common.back_to_lobby"), go: onBack }}
      dock={done
        ? <><BigButton name={t("progress.play_takes")} icon="play" size={34} disabled={!saved} onClick={play} />
            <span className="ph-end"><IconButton name={t("common.record_your_lines")} icon="mic" disabled={!!waiting} onClick={onRecord} /><span aria-hidden="true">{t("record.your_lines")}</span></span></>
        : <><BigButton name={t("common.record_your_lines")} icon="forward" size={34} look={left ? undefined : "second"} disabled={!mine.length || !!waiting} onClick={onRecord} />
            {own && <span className="ph-end"><IconButton name={t("progress.play_takes")} icon="play" disabled={!saved} onClick={play} /><span aria-hidden="true">{t("progress.your_takes")}</span></span>}</>}>
      <section className="ph-sum">
        <div role="status">
          {next.filter((m): m is Message => !!m).map((m, i) => {
            const [icon, colour] = kindOf(m.kind);
            // Work under way needs no icon: the bar says so.
            return <p key={i}>{m.kind !== "work" && <span className="row" style={{ color: `var(${colour})` }}><Icon name={icon} size={20} /></span>}<span>{m.text}</span></p>;
          })}
        </div>
        <div className="ph-sum-row"><progress max={of || 1} value={kept} data-state={allDone ? "done" : undefined} aria-label={t("common.saved")} />
          <span><span className="mono">{kept} / {of}</span> {t("progress.total_saved")}</span></div>
      </section>
      <Scroll className="ph-list" role="list" aria-label={t("progress.title")}>
        {rows.map((r, i) => (
          <div key={r.name + i} role="listitem" className="ph-person">
            <ColourSquare colour={r.colour} />
            <span className="grow"><span className="b cut">{r.name}</span><span className="ph-soft cut">{r.who}{r.left && ` ${t("progress.left")}`}</span></span>
            {!r.original && <span className="mono">{r.kept} / {r.of}</span>}
            <Status is={statusOf(r)} iconOnly />
          </div>
        ))}
      </Scroll>
    </PhoneScreen>
  );
}
