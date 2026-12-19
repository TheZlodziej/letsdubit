import { useEffect, useRef, useState } from "react";
import type { MicClip, MicPort } from "../../ports";
import { Icon } from "../../components/Icon";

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

  const square = <span aria-hidden="true" style={{ width: 10, height: 10, background: "currentColor" }} />;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
      {phase.at === "idle" && <button type="button" className="btn" onClick={record} style={{ width: 128, justifyContent: "center" }}><Icon name="mic" size={14} />Test mic</button>}
      {phase.at === "rec" && (
        <>
          <button type="button" className="btn" onClick={stop} style={{ width: 128, justifyContent: "center" }}>{square}Stop</button>
          <span role="status" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-2)" }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--rec)" }} /><span className="mono">{clock(elapsed)}</span>
          </span>
        </>
      )}
      {phase.at === "done" && (
        <>
          <button type="button" className="btn" onClick={() => play(phase.clip)} style={{ width: 128, justifyContent: "center" }}><Icon name="play" size={14} />Play back</button>
          {/* A refresh icon (Jakub, 18 Dec 03:56), counter-clockwise, in a square button (12:52). */}
          <button type="button" className="btn sq" aria-label="Record again" title="Record again" onClick={record}><Icon name="undo" size={14} /></button>
        </>
      )}
      {phase.at === "play" && (
        <>
          <button type="button" className="btn" onClick={() => { phase.stop(); setPhase({ at: "done", clip: phase.clip }); }} style={{ width: 128, justifyContent: "center" }}>{square}Stop</button>
          <span role="status" className="mono" style={{ color: "var(--text-2)" }}>{clock(Math.min(elapsed, phase.clip.seconds))} / {clock(phase.clip.seconds)}</span>
        </>
      )}
      <span style={{ flex: 1 }} />
      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--text-2)", cursor: "pointer" }} title="Use headphones, or you will hear an echo">
        Hear myself
        <button type="button" role="switch" aria-checked={live} aria-label="Hear myself" onClick={toggleLive}
          style={{ position: "relative", width: 30, height: 18, padding: 0, borderRadius: 9, cursor: "pointer",
            border: `1px solid ${live ? "var(--primary)" : "var(--line-strong)"}`, background: live ? "var(--primary)" : "var(--sunken)" }}>
          <span style={{ position: "absolute", top: 2, left: live ? 14 : 2, width: 12, height: 12, borderRadius: "50%", background: live ? "var(--on-primary)" : "var(--text-2)" }} />
        </button>
      </label>
    </div>
  );
}
