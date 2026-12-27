// Record on a phone (DUB-197): the video, the line and both waveforms, the buttons at the bottom, the rest in two drawers.
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { BigButton, IconButton, PhoneScreen } from "../../components/phone/PhoneScreen";
import { Drawer } from "../../components/phone/Drawer";
import { Scroll } from "../../components/phone/Scroll";
import { Select } from "../../components/Select";
import { Slider } from "../../components/Slider";
import { errors, message } from "../../components/StatusBar";
import { Switch } from "../../components/Switch";
import { UseDefault } from "../../components/UseDefault";
import { cantPlay as cantPlayText } from "../../components/VideoPlayer";
import { Icon } from "../../components/Icon";
import type { PreviousTake } from "../../ports";
import { clock } from "../editor/script";
import { micOptions } from "../player/micOptions";
import { RecordMedia } from "./RecordMedia";
import { TakeRow } from "./TakesMenu";
import { TakeStatus, hearText, offsetText } from "./TakeStatus";
import { STEP_MS, type Recorder } from "./useRecord";
import { WaveBars } from "./WaveBars";
import { t } from "../../language";

/** A line longer than this is in smaller letters. */
const LONG = 90;

export function PhoneRecord({ record }: { record: Recorder }) {
  const { onDone, lines, line, who, tint, phase, busy, now, count, cantPlay, canPlay, c, span, at, head,
    mine, hasTake, done, canGoOn, finishing, canFinish, original, take, takeFrom, jump, stop, preview, recordOrRetake, canRecord, later, keepAndGo, finish,
    micState, level, note, tryMic } = record;
  const [drawer, setDrawer] = useState<"lines" | "more" | null>(null);
  const close = () => { if (phase === "preview") stop(); setDrawer(null); };
  const ready = phase === "ready";
  const n = (lines?.findIndex((l) => l.id === line?.id) ?? -1) + 1;
  const left = mine?.state === "later";
  // Retake takes the current one away: the ones to go back to are right here then (Jakub, 27 Dec: "Previous takes should be
  // visible as soon as I press retake"). Else they are in More.
  const previous = hasTake ? [] : mine?.previous ?? [];
  const lane = (name: string, track: string, content: ReactNode) => (
    <div className="ph-lane" data-track={track} aria-label={name} role="group" onPointerDown={(e: PointerEvent<HTMLElement>) => jump(e)}>{content}</div>
  );
  return (
    <PhoneScreen className="ph-rec" style={tint && ({ "--who": who!.colour, "--on": (tint as Record<string, string>)["--on-accent"] } as CSSProperties)}
      title={line ? `${n} / ${lines!.length}` : ""} titleName={line ? t("record.line_of", { n, count: lines!.length }) : undefined}
      back={{ name: t("common.back"), go: onDone, disabled: busy || phase === "saving" }} bellOff={!ready} spread
      messages={[
        (micState === "blocked" || micState === "missing") && message("err", micState === "blocked" ? t("record.mic_blocked") : t("record.no_mic"),
          <button type="button" className="ph-try" onClick={tryMic}>{t("common.try_again")}</button>),
        ...errors(note),
      ]}
      dock={<>
        <IconButton name={t("record.your_lines")} icon="lines" aria-haspopup="dialog" className={busy ? "ph-hid" : ""} disabled={!ready} onClick={() => setDrawer("lines")} />
        {phase === "preview"
          ? <IconButton name={t("common.stop")} icon="stop" size={26} onClick={stop} />
          : <IconButton name={t("record.preview")} icon="play" size={26} className={busy ? "ph-hid" : ""} disabled={!ready || !line || !canPlay} onClick={preview} />}
        {busy
          ? <BigButton name={t("common.stop")} icon="stop" size={40} look="stop" level={level} onClick={stop} />
          : <BigButton name={done ? t("record.retake") : t("record.record")} icon={done ? "retry" : "record"} size={done ? 28 : 36} look={canGoOn ? "second" : undefined} disabled={!canRecord || !ready} onClick={recordOrRetake} />}
        {finishing
          ? <IconButton name={t("record.finish")} icon="finish" className={busy ? "ph-hid" : canFinish ? "ph-go" : ""} disabled={!canFinish || !ready} onClick={() => void finish()} />
          : <IconButton name={t("record.next")} icon="next-line" className={busy ? "ph-hid" : canGoOn ? "ph-go" : ""} disabled={!canGoOn || !ready} onClick={() => void keepAndGo()} />}
        <IconButton name={t("common.more")} icon="more" aria-haspopup="dialog" className={busy ? "ph-hid" : ""} disabled={!ready} onClick={() => setDrawer("more")} />
      </>}
      drawer={drawer === "lines" ? <LinesDrawer record={record} onClose={close} /> : drawer === "more" ? <MoreDrawer record={record} onClose={close} /> : null}>
      <div className="stage ph-stage">
        {cantPlay && <p role="alert">{cantPlayText()}</p>}
        <RecordMedia record={record} />
        {count != null && <div className="rec-count"><span role="timer" aria-label={t("record.countdown")}>{count}</span></div>}
        {phase === "rec" && <span className="rec-badge"><span aria-hidden="true" />{t("record.rec")}</span>}
        {who && <span className="rec-who"><span aria-hidden="true" className="ph-dot" />{who.name}</span>}
      </div>
      <div className="ph-say" data-long={(line && line.text.length > LONG) || undefined}>
        <p>{line?.text}</p>
        <IconButton name={t("record.later")} icon="later" size={22} className="ph-flag" aria-pressed={left} disabled={!line || !ready} onClick={() => void later()} />
      </div>
      {previous.length > 0 && (
        <section aria-label={t("record.previous_takes")} className="ph-previous ph-tint" inert={busy || phase === "saving"}>
          <h2 className="ph-lane-name">{t("record.previous_takes")}</h2>
          <Scroll><Takes record={record} takes={previous} /></Scroll>
        </section>
      )}
      <section aria-label={t("record.tracks")} className="ph-tracks ph-tint">
        <div className="ph-lane-name"><span>{t("record.original")}</span><span className="mono">{clock(Math.max(0, now))}</span></div>
        {lane(t("record.original"), "original", c && original && <WaveBars sounds={original} from={c.fromMs} span={span} faded={phase === "rec"} />)}
        <div className="ph-lane-name who"><span>{t("record.your_take")}</span></div>
        {lane(t("record.your_take"), "take", c && (phase === "rec" || takeFrom != null)
          ? <WaveBars className="rec-wave-take" sounds={take} from={c.fromMs} span={span} live={phase === "rec"} />
          : phase !== "count" && <span className="ph-none">{done ? t("common.saved") : t("record.not_recorded")}</span>)}
        {line && c && <span aria-hidden="true" className="ph-part" style={{ left: at(line.startMs), width: `${((line.endMs - line.startMs) / span) * 100}%` }} />}
        {c && <span aria-hidden="true" className="rec-head" style={{ left: `${head * 100}%` }} />}
      </section>
    </PhoneScreen>
  );
}

function LinesDrawer({ record: { all, lines, chars, only, filter, shown, picked, pick, untaken }, onClose }: { record: Recorder; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = box.current?.closest<HTMLElement>(".ph-scroll"), on = list?.querySelector<HTMLElement>('[aria-current="step"]');
    // Not scrollIntoView: it moves the page behind the drawer too.
    if (list && on) list.scrollTop = on.offsetTop - (list.clientHeight - on.offsetHeight) / 2;
  }, []);
  const states = new Map(all.map((x) => [x.line, x.state]));
  const mine = chars.filter((x) => lines?.some((l) => l.character === x.id));
  return (
    <Drawer label={t("record.your_lines")} className="ph-lines" onClose={onClose} top={<>
      <div className="ph-head"><h2 className="h2 grow">{t("record.your_lines")}</h2><span className="ph-soft ph-left">{t("record.left", { n: untaken })}</span></div>
      {mine.length > 1 && (
        <Scroll across role="group" aria-label={t("common.character")}>
          {[{ id: "", name: t("record.all_characters"), colour: "" }, ...mine].map((x) => (
            <button key={x.id} type="button" className="ph-chip" aria-pressed={only === x.id} onClick={() => filter(x.id)}>
              {x.id && <span className="ph-dot" aria-hidden="true" style={{ background: x.colour }} />}{x.name}</button>
          ))}
        </Scroll>
      )}
    </>}>
      <div ref={box}>
        {shown.map((l) => {
          const who = chars.find((x) => x.id === l.character);
          return (
            <button key={l.id} type="button" className="ph-line" aria-current={l.id === picked ? "step" : undefined} style={{ "--who": who?.colour ?? "var(--muted)" } as CSSProperties}
              onClick={() => { pick(l.id); onClose(); }}>
              <span className="grow">
                <span className="ph-line-top"><span className="mono">{clock(l.startMs)}</span><span className="b who">{who?.name}</span></span>
                <span className="ph-line-text cut">{l.text}</span>
              </span>
              <TakeStatus state={states.get(l.id) ?? "todo"} />
            </button>
          );
        })}
      </div>
    </Drawer>
  );
}

/** Takes to hear and go back to. */
function Takes({ record: { current, playing, c, span, waveOf, previewTake, stop, useTake, picked }, takes }: { record: Recorder; takes: PreviousTake[] }) {
  return takes.map((x) => (
    <TakeRow key={`${picked} ${x.number} ${x.offsetMs}`} take={x} current={x === current} at={playing?.number === x.number ? playing.at : null} from={c?.fromMs ?? 0} span={span}
      waveform={waveOf} onPreview={() => previewTake(x)} onStop={stop} onUse={() => { if (x !== current) void useTake(x.number); }} />
  ));
}

function MoreDrawer({ record, onClose }: { record: Recorder; onClose: () => void }) {
  const { mine, current, playing, hasTake, offset, move, normalizeOn, normalize, hear, setHear, voice, showAll, setShowAll, device, devices, chooseMic } = record;
  const takes = [...(current ? [current] : []), ...(mine?.previous ?? [])];
  return (
    <Drawer label={t("common.more")} className="ph-tint ph-parts" onClose={onClose}>
      <section>
        <h2 className="ph-label">{t("record.previous_takes")}</h2>
        {takes.length === 0 && <p className="ph-soft">{t("record.not_recorded")}</p>}
        <Takes record={record} takes={takes} />
      </section>
      <section className="ph-row">
        <span id="ph-take-start" className="grow" data-off={!hasTake || undefined}>{t("record.take_start")}</span>
        <div role="group" aria-labelledby="ph-take-start" className="ph-step mono">
          <button type="button" className="ph-sq" disabled={!hasTake} aria-label={t("record.take_earlier")} onClick={() => move(offset - STEP_MS)}><Icon name="back" size={20} /></button>
          <output data-moved={offset !== 0 || undefined}>{offsetText(offset)}</output>
          <button type="button" className="ph-sq" disabled={!hasTake} aria-label={t("record.take_later")} onClick={() => move(offset + STEP_MS)}><Icon name="forward" size={20} /></button>
          <UseDefault disabled={!hasTake || offset === 0} onClick={() => move(0)} />
        </div>
      </section>
      <section className="ph-row"><Switch label={t("record.match")} on={normalizeOn} disabled={!!playing} onChange={normalize} /></section>
      <section className="ph-hear">
        <span className="ph-row"><span className="grow">{t("record.original_level")}</span><span className="mono ph-soft">{hearText(hear)}</span></span>
        <Slider aria-label={t("record.original_level")} min={0} max={1} step={0.05} value={hear} aria-valuetext={hearText(hear)} onChange={(e) => setHear(Number(e.target.value))} />
      </section>
      <section className="ph-row"><Switch label={t("record.everyones")} on={showAll || !voice} disabled={!voice} onChange={setShowAll} /></section>
      <section>
        <h2 className="ph-label">{t("common.microphone")}</h2>
        <Select label={t("common.microphone")} value={device ?? ""} disabled={!devices.length} placeholder={t("common.default_microphone")} onChange={chooseMic} options={devices.length ? micOptions(devices) : []} />
      </section>
    </Drawer>
  );
}
