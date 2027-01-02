// P3 Record for the host dubbing alone (DUB-11), and for a player in a party. On a phone it is PhoneRecord (DUB-197).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../components/Icon";
import { enterKey } from "../../components/keys";
import { cantPlay as cantPlayText } from "../../components/VideoPlayer";
import { StatusBar, errors, message, type Message } from "../../components/StatusBar";
import { Splitter } from "../editor/Splitter";
import { useNotify } from "../notifications/NotifyContext";
import { useMicMessages } from "../player/useMicMessages";
import { micOptions } from "../player/micOptions";
import { clock } from "../editor/script";
import { WaveBars } from "./WaveBars";
import { TakesMenu } from "./TakesMenu";
import { TakeStatus } from "./TakeStatus";
import { TakeStart } from "./TakeStart";
import { HearMenu } from "./HearMenu";
import { RecordMedia } from "./RecordMedia";
import { PhoneRecord } from "./PhoneRecord";
import { STEP_MS, useRecord, type Recorder, type RecordProps } from "./useRecord";
import { Select } from "../../components/Select";
import { UseDefault } from "../../components/UseDefault";
import { EndRecordingDialog } from "../session/EndRecordingDialog";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { t } from "../../language";

/** Draws what is around a screen, for a phone or a wide window. */
export type Look = (phone: boolean, view: ReactNode) => ReactNode;

/** What the party has to say on Record, and the keys of the notifications that say the same. `pick` opens a line. */
export interface Says { messages: (phone: boolean, pick: (line: string) => void) => (Message | false)[]; keys: string[] }

export function RecordScreen({ phone = false, look = (_, view) => view, says, ...props }: RecordProps & { phone?: boolean; look?: Look; says?: Says }) {
  const record = useRecord(props);
  // A tablet that is turned goes to the other one between takes: the video is drawn anew there (DUB-213).
  const [now, setNow] = useState(phone);
  if (now !== phone && record.phase === "ready") setNow(phone);
  return look(now, now ? <PhoneRecord record={record} messages={says?.messages(true, record.pick)} told={says?.keys} /> : <WideRecord record={record} messages={says?.messages(false, record.pick)} host={!!props.host} />);
}

function WideRecord({ record, messages = [], host }: { record: Recorder; messages?: (Message | false)[]; host: boolean }) {
  const {
    party, hasEarly, onDone, lines, chars, all, only, filter, shown, picked, pick, line, who, tint, phase, busy, now, count, cantPlay, canPlay, c, span, at, head,
    mine, done, hasTake, canGoOn, finishing, canFinish, untaken, missing, escAsks, askEarly, setAskEarly, finishEarly, asksEarly, waitsFor, playersTaking,
    original, hear, take, takeFrom, offset, normalizeOn, current, playing,
    jump, stop, preview, previewTake, useTake, waveOf, recordOrRetake, canRecord, later, keepAndGo, finish, move, normalize,
    micNow, silent, level, device, devices, chooseMic, note, stoppedAway, link,
  } = record;
  const micSays = useMicMessages(micNow, { link, wide: true });
  const notify = useNotify();
  // Jakub, 24 Dec: "do not detect silent takes. you can just give notification".
  useEffect(() => { if (silent) notify({ kind: "warn", title: t("record.silent"), key: "silent-take" }); }, [silent, notify]);
  // Splitters (DUB-26): the tracks' height and the line list's width.
  const [tracksH, setTracksH] = useState(178);
  const [listW, setListW] = useState(300);
  const rowsBox = useRef<HTMLDivElement>(null);
  // The current line comes into view whenever it changes (DUB-29).
  useEffect(() => { rowsBox.current?.querySelector('[aria-current="step"]')?.scrollIntoView?.({ block: "nearest" }); }, [picked, only, lines]);
  // The main button is the next thing to do: Record, then going on (DUB-165).
  const main = canGoOn ? "btn" : "btn pri", onward = canGoOn ? "btn pri" : "btn";
  const pickRef = useRef(pick);
  pickRef.current = pick;
  // Kept between draws: the screen is drawn every frame while the video plays, and these don't change then.
  const rows = useMemo(() => {
    const states = new Map(all.map((t) => [t.line, t.state]));
    return shown.map((l) => {
      const ch = chars.find((x) => x.id === l.character);
      return (
        <button key={l.id} type="button" className="rec-ln" aria-current={l.id === picked ? "step" : undefined} onClick={() => pickRef.current(l.id)}
          // Each row in its own character's colour, its status dot too (Jakub, 17 Dec 01:14).
          style={{ "--who": ch?.colour ?? "var(--muted)" } as React.CSSProperties}>
          <span className="rec-ln-top">
            <span className="lbl mono">{clock(l.startMs)}</span>
            <span className="rec-ln-who who">{ch?.name}</span>
            <TakeStatus state={states.get(l.id) ?? "todo"} />
          </span>
          <span className="rec-ln-text">{l.text}</span>
        </button>
      );
    });
  }, [shown, all, chars, picked]);

  return (
    <div className="rec">
      <div className="rec-body" style={tint}>
        <main className="rec-main">
          <div className="stage rec-stage">
            {cantPlay && <p role="alert">{cantPlayText()}</p>}
            <RecordMedia record={record} />
            {count != null && <div className="rec-count"><span role="timer" aria-label={t("record.countdown")}>{count}</span></div>}
            {phase === "rec" && <span className="rec-badge"><span aria-hidden="true" />{t("record.rec")}</span>}
            {who && <span className="rec-who"><span aria-hidden="true" className="rec-who-dot" />{who.name}</span>}
            {line && !cantPlay && <span className="stage-subs"><span className="stage-sub">{line.text}</span></span>}
          </div>
          <Splitter label={t("record.resize_video")} axis="y" sign={-1} value={tracksH} min={184} max={400} onChange={setTracksH} />
          <div className="rec-under" style={{ minHeight: tracksH }}>
          <section aria-label={t("record.tracks")} className="rec-tracks" data-busy={phase === "count" || phase === "rec" || phase === "saving" || undefined}>
            <div className="rec-trk" data-track="subtitles"><span className="nm">{t("common.subtitles")}</span><div className="ar" onPointerDown={jump}>
              {line && c && <span className="rec-sub" style={{ left: at(line.startMs), width: `${((line.endMs - line.startMs) / span) * 100}%` }}>{line.text}</span>}
            </div></div>
            <div className="rec-trk" data-track="original"><span className="nm">{t("record.original")}
              <HearMenu hear={hear} busy={busy} />
            </span><div className="ar" onPointerDown={jump}>
              {c && original && <WaveBars sounds={original} from={c.fromMs} span={span} faded={phase === "rec"} />}
            </div></div>
            <div className="rec-trk" data-track="take"><span className="nm who" data-take-name>{t("record.your_take")}</span><div className="ar" onPointerDown={jump}>
              {c && (phase === "rec" || takeFrom != null)
                ? <WaveBars className="rec-wave-take" sounds={take} from={c.fromMs} span={span} live={phase === "rec"} />
                : <span className="rec-none">{done ? t("common.saved") : t("record.not_recorded")}</span>}
            </div></div>
            {c && <span aria-hidden="true" className="rec-line-start" style={{ left: `calc(132px + (100% - 132px) * ${(c.recordMs - c.fromMs) / span})` }} />}
            {c && now <= c.stopMs + 500 && <span aria-hidden="true" className="rec-head" style={{ left: `calc(132px + (100% - 132px) * ${head})` }} />}
          </section>
          {/* Move take start shows before the first take too, off until there is one (DUB-26). */}
          <div className="rec-slip">
            <span id="take-start">{t("record.take_start")}</span>
            <div role="group" aria-labelledby="take-start" className="fld fld-mask mono rec-slip-group">
              <button type="button" className="fld-btn" disabled={!hasTake || busy} aria-label={t("record.take_earlier")} onClick={() => move(offset - STEP_MS)}><Icon name="back" /><span className="kbd">,</span></button>
              <span className="fld-sep" />
              <TakeStart offset={offset} move={move} disabled={!hasTake || busy} />
              <span className="fld-sep" />
              <button type="button" className="fld-btn" disabled={!hasTake || busy} aria-label={t("record.take_later")} onClick={() => move(offset + STEP_MS)}><span className="kbd">.</span><Icon name="forward" /></button>
              <UseDefault disabled={!hasTake || busy || offset === 0} onClick={() => move(0)} />
            </div>
            <span className="vline" aria-hidden="true" />
            <label className="check rec-normalize" title={t("record.match_hint")}>
              <input type="checkbox" checked={normalizeOn} disabled={busy || phase === "preview"} onChange={(e) => normalize(e.target.checked)} />{t("record.match")}
            </label>
            {/* Always in its place, off until there's a previous take (Jakub, 23 Dec: "i dont want the button to appear out of nowhere"). */}
            <TakesMenu key={picked} current={current} previous={mine?.previous ?? []} disabled={busy || phase === "saving"}
              playing={playing} from={c?.fromMs ?? 0} span={span} waveform={waveOf} onPreview={previewTake}
              onStop={stop} onUse={(n) => void useTake(n)} />
          </div>
          </div>
        </main>
        <Splitter label={t("record.resize_list")} axis="x" sign={-1} value={listW} min={220} max={560} onChange={setListW} />
        <div className="rec-lines" style={{ width: listW }}>
          <nav aria-label={t("record.your_lines")} className="rec-lines-nav">
            <div className="rec-lines-h">
              <h2 className="h2">{t("record.your_lines")}</h2><span className="lbl">{t("record.left", { n: untaken })}</span>
            </div>
            {chars.length > 1 && (
              <div className="rec-filter"><span className="lbl" aria-hidden="true">{t("common.character")}</span>
                <Select label={t("common.character")} value={only} onChange={filter} options={[{ value: "", label: t("record.all_characters") },
                  ...chars.filter((x) => lines?.some((l) => l.character === x.id)).map((x) => ({ value: x.id, label: x.name, swatch: x.colour }))]} />
              </div>
            )}
            {/* Only the lines scroll; the header and filter stay put (DUB-29). */}
            <div className="rec-rows" ref={rowsBox}>
            {rows}
            </div>
          </nav>
          {/* Jakub, 26 Dec: "there should also be a button that goes back to progress screen next to finish early one". */}
          <div className="rec-lines-f">
            {party && <button type="button" className="btn" title={t("record.progress")} onClick={onDone} disabled={phase !== "ready"}><Icon name="back" />{t("record.progress")}</button>}
            {hasEarly && (
              <button type="button" className="btn" title={waitsFor || t("record.finish_early")} onClick={() => (asksEarly ? setAskEarly(true) : void finishEarly())} disabled={!all.length || phase !== "ready" || !!waitsFor}>
                <Icon name="finish" />{t("record.finish_early")}{escAsks && <span className="kbd">Esc</span>}</button>
            )}
          </div>
        </div>
      </div>
      <StatusBar
        lead={<>
          <span className="mono rec-now">{clock(Math.max(0, now))}</span>
          {/* Jakub, 22 Dec 18:44: "the whole microphone thingi should be on the bottom". */}
          <div className="rec-in">
            <span className="meter rec-meter" role="img" aria-label={t("record.mic_level")}>
              {Array.from({ length: 10 }, (_, k) => <span key={k} className={k < Math.round(level * 10) ? "on" : undefined} />)}
            </span>
            {devices.length > 0 && (
              <Select label={t("common.microphone")} className="rec-mic" value={device ?? ""} placeholder={t("common.default_microphone")} disabled={busy}
                onChange={chooseMic} options={micOptions(devices)} />
            )}
          </div>
        </>}
        messages={[
          ...micSays.messages,
          ...errors(note),
          message("info", stoppedAway && t("record.left_page")),
          ...messages,
        ]}>
        {busy || phase === "preview"
          ? <button type="button" className={busy ? "btn del" : "btn"} onClick={stop}><Icon name="stop" />{t("common.stop")}<span className="kbd">{busy ? "Esc" : t("record.space")}</span></button>
          : <>
              <button type="button" className={main} data-record style={canGoOn ? undefined : tint} title={done ? t("record.retake") : t("record.record")} onClick={recordOrRetake} disabled={!canRecord || phase !== "ready"}>
                <Icon name={done ? "retry" : "record"} /><span className="btn-t">{done ? t("record.retake") : t("record.record")}</span><span className="kbd">R</span></button>
              <button type="button" className="btn" title={t("record.preview")} onClick={preview} disabled={!line || !canPlay || phase !== "ready"}>
                <Icon name="play" /><span className="btn-t">{t("record.preview")}</span><span className="kbd">{t("record.space")}</span></button>
              <button type="button" className="btn" title={t("record.later")} aria-pressed={mine?.state === "later"} data-flagged={mine?.state === "later" || undefined} onClick={() => void later()} disabled={!line || phase !== "ready"}>
                <Icon name="later" /><span className="btn-t">{t("record.later")}</span><span className="kbd">L</span></button>
              {finishing
                ? <button type="button" className={onward} style={canGoOn ? tint : undefined} onClick={() => void finish()} disabled={!canFinish || phase !== "ready"}>
                    <Icon name="finish" />{t("record.finish")}<span className="kbd">{enterKey()}</span></button>
                : <button type="button" className={onward} style={canGoOn ? tint : undefined} onClick={() => void keepAndGo()} disabled={!canGoOn || phase !== "ready"}>
                    <Icon name="next-line" />{t("record.next")}<span className="kbd">{enterKey()}</span></button>}
            </>}
      </StatusBar>
      {micSays.dialog}
      {askEarly && host && <EndRecordingDialog left={missing} taking={playersTaking} early onYes={() => void finishEarly()} onNo={() => setAskEarly(false)} />}
      {askEarly && !host && (
        // Asked only with lines missing, so it's red as End recording is (DUB-195).
        <ConfirmDialog kind="warn" title={t("record.finish_ask")} yes={t("record.finish")} no={t("common.keep_recording")} onYes={() => void finishEarly()} onNo={() => setAskEarly(false)}>
          {t("record.no_take_yet", { n: untaken })}
        </ConfirmDialog>
      )}
    </div>
  );
}
