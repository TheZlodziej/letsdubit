import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { length } from "../features/projects/format";
import { Icon } from "./Icon";
import { Slider } from "./Slider";
import { useVolume } from "./useVolume";
import { VolumeControl } from "./VolumeControl";
import { t, language } from "../language";

/** In the place of a video that doesn't load, on every screen. */
export const cantPlay = () => t("common.cant_play");

export const SKIP_S = 5;
/** In full screen the bar goes this long after the mouse stops. */
const IDLE_MS = 2500;

/** Play or Pause in a player's bar, with what is before and after around it. */
export function PlayerButtons({ on, playing, toggle, list }: {
  on: boolean; playing: boolean; toggle: () => void; list?: { previous?: () => void; next?: () => void; names: [previous: string, next: string] };
}) {
  const say = playing ? t("common.pause") : t("common.play");
  const around = (name: string, icon: "prev" | "next", go?: () => void) => <button type="button" className="tp" aria-label={name} title={name} disabled={!go} onClick={go}><Icon name={icon} /></button>;
  return (
    <>
      {list && around(list.names[0], "prev", list.previous)}
      <button type="button" className="tp" aria-label={say} title={playing ? t("player.pause_key") : t("player.play_key")} disabled={!on} onClick={toggle}><Icon name={playing ? "pause" : "play"} /></button>
      {list && around(list.names[1], "next", list.next)}
    </>
  );
}

/** Where it is, the slider, and how long it is; all in seconds. */
export function PlayerSeek({ on, at, long, seek }: { on: boolean; at: number; long: number; seek: (s: number) => void }) {
  return (
    <>
      <span className="mono player-now">{length(Math.floor(at) * 1000)}</span>
      <Slider aria-label={t("player.seek")} className="player-seek" max={long || 1} step="any" value={Math.min(at, long || 1)} disabled={!on}
        aria-valuetext={t("player.at", { at: length(Math.floor(at) * 1000), length: length(long * 1000) })} onChange={(e) => seek(Number(e.target.value))} />
      <span className="mono player-long">{length(long * 1000)}</span>
    </>
  );
}

/** iPhones can only show the video itself in full screen. */
type PhoneVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/** Where a video is, and whether it plays. */
export interface Resume { at: number; playing: boolean }

/**
 * A dubbed video with the app's own bar (Jakub, 22 Dec 06:36: "custom navigation so its all cohesive"; canvas Result):
 * the same player in Library, Export and Result. `problem` shows in the video's place. With `list`, Previous video and
 * Next video are around Play; one that is missing is off.
 */
export function VideoPlayer({ src, problem = "", subtitles, autoPlay = false, resume, list, keysIn, children }: {
  src: string | null; problem?: string; subtitles?: string; autoPlay?: boolean;
  /** Where it was when this screen gave way to another one with the same video (DUB-216). */
  resume?: RefObject<Resume | null>; list?: { previous?: () => void; next?: () => void };
  /** What its keys work in: the dialog around it. The player alone without it. */
  keysIn?: RefObject<HTMLElement | null>;
  /** In the video's place while there is none. */
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<PhoneVideo>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [long, setLong] = useState(0);
  const [broken, setBroken] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [full, setFull] = useState(false);
  /** Its width for its height. */
  const [shape, setShape] = useState(16 / 9);
  const [idle, setIdle] = useState(false);
  const sound = useVolume();
  const { volume, muted } = sound;
  const wrong = problem || (broken ? cantPlay() : "");
  const on = !!src && !wrong;

  useEffect(() => { setBroken(false); setPlaying(false); setAt(0); setLong(0); }, [src, problem]);
  // So the keys work at once.
  useEffect(() => { if (on && autoPlay) video.current?.focus(); }, [on, src, autoPlay]);
  useEffect(() => { if (video.current) { video.current.volume = volume; video.current.muted = muted; } }, [volume, muted, on]);
  useEffect(() => { const t = video.current?.textTracks?.[0]; if (t) t.mode = captions ? "showing" : "hidden"; }, [captions, on, src]);

  useEffect(() => {
    const heard = () => setFull(!!box.current && document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", heard);
    return () => document.removeEventListener("fullscreenchange", heard);
  }, []);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const awake = () => {
    setIdle(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setIdle(true), IDLE_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  // A turned tablet changes the phone's screen for the wide one: the video goes on there.
  useLayoutEffect(() => {
    const v = video.current;
    if (!v || !resume) return;
    return () => { resume.current = { at: v.currentTime, playing: !v.paused && !v.ended }; };
  }, [on, src, resume]);
  const goOn = (v: HTMLVideoElement) => {
    const was = resume?.current;
    if (!was) return;
    resume.current = null;
    v.currentTime = was.at;
    setAt(was.at);
    if (was.playing) void v.play()?.catch?.(() => undefined);
  };

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play()?.catch?.(() => undefined);
    else v.pause();
  };
  const seek = (s: number) => {
    const to = Math.max(0, Math.min(long, s));
    setAt(to);
    if (video.current) video.current.currentTime = to;
  };
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (document.fullscreenEnabled) { awake(); void box.current?.requestFullscreen().catch(() => undefined); }
    else video.current?.webkitEnterFullscreen?.();
  };
  const canFull = document.fullscreenEnabled || "webkitEnterFullscreen" in HTMLVideoElement.prototype;

  const keys = (e: KeyboardEvent) => {
    awake();
    const on = e.target as HTMLElement;
    // A focused button takes Space itself; the volume slider its arrows.
    if (e.key === " " && on.tagName !== "BUTTON") toggle();
    else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && on.getAttribute("aria-label") !== t("player.volume")) seek((video.current?.currentTime ?? 0) + (e.key === "ArrowLeft" ? -SKIP_S : SKIP_S));
    else if (e.key.toLowerCase() === "f" && !e.ctrlKey && !e.metaKey && !e.altKey && canFull) toggleFull();
    else return;
    e.preventDefault();
  };
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const el = (keysIn ?? box).current!;
    const key = (e: KeyboardEvent) => latest.current(e);
    el.addEventListener("keydown", key);
    return () => el.removeEventListener("keydown", key);
  }, [keysIn]);
  const fullName = full ? t("player.leave_full") : t("player.full");
  return (
    <div ref={box} className="player" data-full={full || undefined} data-idle={(full && idle && playing) || undefined} onMouseMove={awake}>
      <div className="stage">
        {wrong ? <p role="alert">{wrong}</p> : !src ? children : (
          <video ref={video} src={src} autoPlay={autoPlay} playsInline preload="auto" tabIndex={0} aria-label={t("common.dubbed_video")}
            onClick={toggle} onContextMenu={(e) => e.preventDefault()} onError={() => setBroken(true)}
            style={{ "--shape": shape } as CSSProperties}
            onLoadedMetadata={(e) => { const { videoWidth: w, videoHeight: h } = e.currentTarget; if (w && h) setShape(w / h); goOn(e.currentTarget); }}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
            onDurationChange={(e) => { const d = e.currentTarget.duration; setLong(Number.isFinite(d) ? d : 0); }}
            onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}>
            {subtitles && <track kind="subtitles" src={subtitles} srcLang={language()} label={t("common.subtitles")} default />}
          </video>
        )}
      </div>
      <div className="stage-bar tight">
        <PlayerButtons on={on} playing={playing} toggle={toggle} list={list && { ...list, names: [t("player.previous"), t("player.next")] }} />
        <PlayerSeek on={on} at={at} long={long} seek={seek} />
        {subtitles && <button type="button" className="tp" aria-label={t("common.subtitles")} title={t("common.subtitles")} aria-pressed={captions}
          onClick={() => setCaptions((c) => !c)}><Icon name="subtitles" /></button>}
        <VolumeControl {...sound} />
        {canFull && <button type="button" className="tp" aria-label={fullName} title={`${fullName} (F)`} disabled={!on && !full} onClick={toggleFull}><Icon name={full ? "exit-full" : "full"} /></button>}
      </div>
    </div>
  );
}
