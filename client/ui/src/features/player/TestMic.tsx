import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { MicClip, MicPort } from "../../ports";
import { Icon } from "../../components/Icon";
import { Switch } from "../../components/Switch";

const LIMIT_S = 10;

type Phase = { at: "idle" } | { at: "rec"; since: number } | { at: "clip"; clip: MicClip; playing: boolean };

/** Record (up to 10 s), Stop, then Play or Reset; and Hear myself (canvas: Testing the microphone: every state). */
export function TestMic({ port }: { port: MicPort }) {
  const [phase, setPhase] = useState<Phase>({ at: "idle" });
  /** How far the recording or the playback is, 0 to 1: the button's fill. */
  const [done, setDone] = useState(0);
  const [live, setLive] = useState(false);
  const main = useRef<HTMLButtonElement>(null);
  const current = useRef(phase);
  current.current = phase;
  const here = useRef(true);
  const stopping = useRef(false);

  const hear = (on: boolean) => { port.monitor(on); setLive(on); };
  const pause = (clip: MicClip) => { clip.pause(); setPhase({ at: "clip", clip, playing: false }); };
  const play = (clip: MicClip) => {
    // Never both at once (Jakub, 23 Dec).
    hear(false);
    setPhase({ at: "clip", clip, playing: true });
    const over = () => { if (here.current) setPhase((p) => p.at === "clip" && p.clip === clip ? { ...p, playing: false } : p); };
    clip.play(() => { setDone(0); over(); }).catch(over);
  };
  const record = () => {
    hear(false);
    port.startRecording();
    setDone(0);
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
    stopping.current = false;
    if (!here.current) return;
    setDone(0);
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
    if (!live && phase.at === "clip" && phase.playing) pause(phase.clip);
    hear(!live);
  };

  const fill = phase.at === "idle" ? {} : { "data-fill": true, style: { "--at": `${done * 100}%` } as CSSProperties };
  const name = phase.at !== "clip" ? undefined : phase.playing ? "Pause" : "Play";
  const press = () => {
    if (phase.at === "idle") record();
    else if (phase.at === "rec") void stop();
    else if (phase.playing) pause(phase.clip);
    else play(phase.clip);
  };

  return (
    <div className="mic-test">
      {/* One button through every state, so the keyboard's focus stays on it. */}
      <button ref={main} type="button" className={name ? "btn sq" : "btn"} aria-label={name} title={name} onClick={press} {...fill}>
        {phase.at === "idle" && <><Icon name="mic" />Record</>}
        {phase.at === "rec" && <><Icon name="stop" />Stop</>}
        {phase.at === "clip" && <Icon name={phase.playing ? "pause" : "play"} />}
      </button>
      {phase.at === "clip" && <button type="button" className="btn sq" aria-label="Reset" title="Reset" onClick={() => reset(phase.clip)}><Icon name="retry" /></button>}
      {phase.at === "rec" && <span role="status" className="sr">Recording</span>}
      <span className="grow" />
      <Switch label="Hear myself" on={live} onChange={toggleHear} title="Use headphones, or you will hear an echo" />
    </div>
  );
}
