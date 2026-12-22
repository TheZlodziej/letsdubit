import { useEffect, useRef, useState } from "react";
import type { MicClip, MicPort } from "../../ports";
import { Icon } from "../../components/Icon";
import { Status } from "../../components/Status";
import { Switch } from "../../components/Switch";

const LIMIT_S = 10;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

type Phase = { at: "idle" } | { at: "rec"; since: number } | { at: "done"; clip: MicClip } | { at: "play"; clip: MicClip; since: number; stop: () => void };

/** Test mic (record up to 10 s, play back) and Hear myself, from the canvas's Join screen. */
export function TestMic({ port }: { port: MicPort }) {
  const [phase, setPhase] = useState<Phase>({ at: "idle" });
  const [now, setNow] = useState(() => performance.now());
  const [live, setLive] = useState(false);
  const current = useRef(phase);
  current.current = phase;

  useEffect(() => {
    if (phase.at !== "rec" && phase.at !== "play") return;
    const t = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(t);
  }, [phase.at]);

  // Stop everything when the screen goes away.
  useEffect(() => () => {
    const p = current.current;
    if (p.at === "play") p.stop();
    if (p.at === "rec") void port.stopRecording();
    port.monitor(false);
  }, [port]);

  const record = () => {
    if (live) { port.monitor(false); setLive(false); }
    port.startRecording();
    setNow(performance.now());
    setPhase({ at: "rec", since: performance.now() });
  };
  const stop = async () => setPhase({ at: "done", clip: await port.stopRecording() });
  const play = (clip: MicClip) => {
    const stopPlaying = clip.play(() => setPhase({ at: "done", clip }));
    setNow(performance.now());
    setPhase({ at: "play", clip, since: performance.now(), stop: stopPlaying });
  };
  const toggleLive = () => {
    port.monitor(!live);
    setLive(!live);
  };

  const elapsed = phase.at === "rec" || phase.at === "play" ? Math.max(0, (now - phase.since) / 1000) : 0;
  useEffect(() => { if (phase.at === "rec" && elapsed >= LIMIT_S) void stop(); });

  return (
    <div className="mic-test">
      {phase.at === "idle" && <button type="button" className="btn" onClick={record}><Icon name="mic" />Test mic</button>}
      {phase.at === "rec" && (
        <>
          <button type="button" className="btn" onClick={stop}><Icon name="stop" />Stop</button>
          <span role="status" className="row"><Status is="recording" iconOnly /><span className="mono">{clock(elapsed)} / {clock(LIMIT_S)}</span></span>
        </>
      )}
      {phase.at === "done" && (
        <>
          <button type="button" className="btn" onClick={() => play(phase.clip)}><Icon name="play" />Play back</button>
          {/* A refresh icon (Jakub, 18 Dec 03:56), counter-clockwise, in a square button (12:52). */}
          <button type="button" className="btn sq" aria-label="Record again" title="Record again" onClick={record}><Icon name="retry" /></button>
        </>
      )}
      {phase.at === "play" && (
        <>
          <button type="button" className="btn" onClick={() => { phase.stop(); setPhase({ at: "done", clip: phase.clip }); }}><Icon name="stop" />Stop</button>
          <span role="status" className="mono">{clock(Math.min(elapsed, phase.clip.seconds))} / {clock(phase.clip.seconds)}</span>
        </>
      )}
      <span className="grow" />
      <Switch label="Hear myself" on={live} onChange={toggleLive} title="Use headphones, or you will hear an echo" />
    </div>
  );
}
