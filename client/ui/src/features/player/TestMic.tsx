import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { MicClip, MicPort } from "../../ports";
import { Icon } from "../../components/Icon";
import { Switch } from "../../components/Switch";
import { t } from "../../language";

const LIMIT_S = 10;

type Phase = { at: "idle" } | { at: "rec"; since: number } | { at: "clip"; clip: MicClip; playing: boolean };

/** Record (up to 10 s), Stop, then Play or Reset; and Hear myself (canvas: Testing the microphone: every state). */
export function TestMic({ port, oneButton = false, disabled = false, onSilent }: { port: MicPort;
  /** The browser still asks for the microphone. */
  disabled?: boolean;
  /** Whether the last recording had no sound in it, for the screen to say so; over once it records again (DUB-222). */
  onSilent?: (silent: boolean) => void;
  /** A phone's (DUB-197): Test mic records, Stop plays it back at once, and then it can be tested again. */
  oneButton?: boolean }) {
  const [phase, setPhase] = useState<Phase>({ at: "idle" });
  /** How far the recording or the playback is, 0 to 1: the button's fill. */
  const [done, setDone] = useState(0);
  const [live, setLive] = useState(false);
  const main = useRef<HTMLButtonElement>(null);
  const current = useRef(phase);
  current.current = phase;
  const here = useRef(true);
  /** Each recording is stopped once: at its limit it was stopped again before the next draw, and lost (DUB-217). */
  const stopping = useRef(false);

  const silent = useRef(onSilent);
  silent.current = onSilent;
  useEffect(() => () => silent.current?.(false), [port]);

  const hear = (on: boolean) => { port.monitor(on); setLive(on); };
  const pause = (clip: MicClip) => { clip.pause(); setPhase({ at: "clip", clip, playing: false }); };
  const play = (clip: MicClip) => {
    // Never both at once (Jakub, 23 Dec).
    hear(false);
    setPhase({ at: "clip", clip, playing: true });
    const over = () => { if (here.current) setPhase((p) => p.at === "clip" && p.clip === clip ? (oneButton ? { at: "idle" } : { ...p, playing: false }) : p); };
    clip.play(() => { setDone(0); over(); }).catch(over);
  };
  const record = () => {
    hear(false);
    silent.current?.(false);
    port.startRecording();
    setDone(0);
    stopping.current = false;
    setPhase({ at: "rec", since: performance.now() });
  };
  const reset = (clip: MicClip) => {
    clip.pause();
    setPhase({ at: "idle" });
    // Reset goes away: the keyboard goes on from Record.
    main.current?.focus();
  };
  const stop = async () => {
    if (stopping.current) return;
    stopping.current = true;
    const clip = await port.stopRecording();
    if (!here.current) return;
    setDone(0);
    // There is nothing to play.
    if (clip.silent) { silent.current?.(true); return setPhase({ at: "idle" }); }
    if (oneButton && clip.seconds > 0) return play(clip);
    setPhase(clip.seconds > 0 ? { at: "clip", clip, playing: false } : { at: "idle" });
  };

  const moving = phase.at === "rec" || (phase.at === "clip" && phase.playing);
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => {
      const p = current.current;
      if (p.at === "clip") return setDone(p.clip.position());
      if (p.at !== "rec") return;
      const part = (performance.now() - p.since) / 1000 / LIMIT_S;
      setDone(Math.min(1, part));
      if (part >= 1) void stop();
    }, 100);
    return () => clearInterval(t);
  }, [moving, port]);

  // Stop everything when the screen goes away.
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      const p = current.current;
      if (p.at === "clip") p.clip.pause();
      if (p.at === "rec" && !stopping.current) void port.stopRecording();
      port.monitor(false);
    };
  }, [port]);

  const toggleHear = () => {
    if (!live && phase.at === "clip" && phase.playing) (oneButton ? reset : pause)(phase.clip);
    hear(!live);
  };

  const fill = phase.at === "idle" ? {} : { "data-fill": true, style: { "--at": `${done * 100}%` } as CSSProperties };
  const press = () => {
    if (phase.at === "idle") record();
    else if (phase.at === "rec") void stop();
    else if (oneButton) reset(phase.clip);
    else if (phase.playing) pause(phase.clip);
    else play(phase.clip);
  };

  return (
    <div className="mic-test">
      {/* One button, one width, through every state: the keyboard's focus stays on it and nothing moves. */}
      <button ref={main} type="button" className="btn" disabled={disabled} onClick={press} {...fill}>
        {phase.at === "idle" && <><Icon name="mic" />{oneButton ? t("settings.test_mic") : t("mic.record")}</>}
        {(phase.at === "rec" || (oneButton && phase.at === "clip")) && <><Icon name="stop" />{t("common.stop")}</>}
        {!oneButton && phase.at === "clip" && (phase.playing ? <><Icon name="pause" />{t("common.pause")}</> : <><Icon name="play" />{t("common.play")}</>)}
      </button>
      {!oneButton && phase.at === "clip" && <button type="button" className="btn sq" aria-label={t("mic.reset")} title={t("mic.reset")} onClick={() => reset(phase.clip)}><Icon name="retry" /></button>}
      {phase.at === "rec" && <span role="status" className="sr">{t("mic.recording")}</span>}
      <span className="grow" />
      <Switch label={t("common.hear_myself")} on={live} disabled={disabled} onChange={toggleHear} title={t("mic.echo")} />
    </div>
  );
}
