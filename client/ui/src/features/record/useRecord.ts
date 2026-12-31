// P3 Record (DUB-11): pick a line, count in, record, listen, keep or redo. The wide and the phone view show it (DUB-197).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { BeepPort, Character, Line, LineTake, MicDevice, MicPort, MicState, OriginalVoice, PreviousTake, Project, ProjectsPort, TakesPort } from "../../ports";
import { textOn } from "../../theme/theme";
import { byCharacter, countdown, cue, firstLine, nextLine, PRE_ROLL_MS, taken } from "./cue";
import { asHeard, fifty } from "./WaveBars";
import { clipSounds } from "./clipSounds";
import { canHear, levels, MODES, modeNow, toward, type Levels, type Mode } from "./hearing";
import { isTyping } from "../../components/keys";
import { useNotify } from "../notifications/NotifyContext";
import { t, reason } from "../../language";

export interface RecordProps {
  project: Project;
  /** Read only: lines are changed in the line editor, never here (DUB-94). */
  projects: Omit<ProjectsPort, "saveScript">;
  takes: TakesPort;
  mic: MicPort;
  /** Beeps on each number of the countdown (DUB-143). */
  beep?: BeepPort;
  /** The microphone picked in Settings; null: the default one. */
  deviceId?: string | null;
  /** A mic picked here (Jakub, 17 Dec 23:54): the app remembers it. */
  onMic?: (deviceId: string | null) => void;
  /** A player in a party (DUB-12): each line plays from its own clip, which starts `leadMs` before the line. */
  clips?: (line: string) => { url: string; leadMs: number; peaks?: () => Promise<Uint8Array>; voice?: Uint8Array } | null;
  /** Finish: back to the Lobby. */
  onDone: () => void;
  /** In a party (DUB-37): Progress goes back to everyone's, keeping takes not kept yet. Only its host has Finish early. */
  party?: boolean;
  /** Hosting that party (DUB-134): Finish early ends the recording for everyone. */
  host?: { /** Lines the players have no take for yet. */ playersLeft: number; end: () => void };
}

export type Phase = "ready" | "count" | "rec" | "saving" | "preview";

/** How long the original voice takes to go down or back up at the line's edges, in the video's ms. */
const LEVEL_FADE_MS = 50;
/** How far a sound beside the video may be from it before it's put right. */
const OUT_OF_STEP_MS = 80;
export const STEP_MS = 100;
/** How far a take can be moved, either way. */
export const MOVE_MS = 2000;
/** A take stopped before this much sound is one called off: Stop came as the countdown ended (DUB-123). */
const SHORTEST_MS = 300;
/** The loudest sample of a take with nobody in it, 0 to 1: a muted microphone gives 0 or a faint hiss (DUB-123). */
const SILENT = 0.005;

/** It has a take that isn't kept yet, also when it's left for later (DUB-123). */
const waits = (t: LineTake) => taken(t) && t.state !== "kept";

export type Recorder = ReturnType<typeof useRecord>;

/** The lines, the takes, the microphone and what plays now. */
export function useRecord({ project, projects, takes, mic, beep, deviceId = null, onMic, clips, onDone, party = false, host }: RecordProps) {
  // Changing the mic while dubbing (Jakub, 17 Dec 23:54).
  const [device, setDevice] = useState(deviceId);
  const [devices, setDevices] = useState<MicDevice[]>([]);
  // Goes up to open the same microphone once more (DUB-148).
  const [opened, setOpened] = useState(0);
  const notify = useNotify();
  const [lines, setLines] = useState<Line[] | null>(null);
  const [chars, setChars] = useState<Character[]>([]);
  const [askEarly, setAskEarly] = useState(false);
  // One character at a time (DUB-26): "" shows every character's lines.
  const [only, setOnly] = useState("");
  const [takeWave, setTakeWave] = useState<Uint8Array | null>(null);
  // A player's Original: the loudness of the line's clip, from where the clip starts (Jakub, 17 Dec 23:54).
  const [clipLoud, setClipLoud] = useState<{ line: string; at: number; w: Uint8Array } | null>(null);
  // Each line's own voice, for an Original with only the character you record (DUB-128, Jakub, 25 Dec: "The original
  // waveform should be only of the character so you know when to start"), and everyone's where a line has none (DUB-202).
  const [voices, setVoices] = useState<OriginalVoice[]>([]);
  const [stored, setAll] = useState<LineTake[]>([]);
  // Only the takes of the lines shown here: in a party the host's project has the players' lines too.
  const all = useMemo(() => stored.filter((t) => lines?.some((l) => l.id === t.line)), [stored, lines]);
  // Leaving a party's Record (Back to the lobby) keeps takes not kept yet, as Finish early did (DUB-37).
  const latest = useRef<LineTake[]>([]);
  latest.current = all;
  useEffect(() => () => {
    if (!party) return;
    for (const t of latest.current.filter(waits)) void takes.keep(project.id, t.line).catch(() => {});
  }, [party, takes, project.id]);
  const [picked, setPicked] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("ready");
  const [now, setNow] = useState(0);
  const [micState, setMicState] = useState<MicState | null>(null);
  const [level, setLevel] = useState(0);
  const [note, setNote] = useState("");
  const [video, setVideo] = useState<string | null>(null);
  const [takeUrl, setTakeUrl] = useState<string | null>(null);
  const [loud, setLoud] = useState<Uint8Array | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const takeEl = useRef<HTMLAudioElement>(null);
  // The music and the other characters without this line's character, played instead of the video's sound once the
  // voices are split (Jakub, 20 Dec 23:11: "I'd like to not hear the original voice lines at all when I'm recording them").
  const [others, setOthers] = useState<string | null>(null);
  const othersEl = useRef<HTMLAudioElement>(null);
  // A player's clip brings its own two sounds (DUB-202).
  const [clipOwn, setClipOwn] = useState<{ line: string; without: string; voice: string } | null>(null);
  const voiceEl = useRef<HTMLAudioElement>(null);
  const phaseRef = useRef<Phase>("ready");
  const frame = useRef(0);
  const recStart = useRef(0);
  const takePlaying = useRef(false);
  // The countdown before there is any video to play: the first frame stands still until `until` (DUB-100).
  const still = useRef<{ firstMs: number; until: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  // The mic's level while recording, for the live waveform (Jakub, 17 Dec 01:17).
  const heard = useRef<[number, number][]>([]);
  // The video time the last frame saw, to place each mic level (DUB-29).
  const lastT = useRef(0);
  /** How loud everything plays (Jakub, 31 Dec: "it's not original voice volume anymore its just volume"). */
  const [volume, setLoudness] = useState(1);
  // The speaker mutes and brings back the volume from before (Jakub, 31 Dec: "clicking on the speaker icon should
  // mute/unmute it"); all of it when the slider was what went to 0.
  const [unmuted, setUnmuted] = useState(1);
  const setVolume = (v: number) => { setUnmuted(1); setLoudness(v); };
  const toggleMute = () => { if (volume > 0) { setUnmuted(volume); setLoudness(0); } else setLoudness(unmuted); };
  // What Preview plays, picked for a line as it is: it's chosen again once its take is recorded or cleared (DUB-202).
  const [choice, setChoice] = useState<{ mode: Mode; line: string; take: boolean } | null>(null);
  /** Match original volume for the next take (DUB-64): on at first, as you last left it. */
  const [normalizeNext, setNormalizeNext] = useState(true);
  // How loud each sound was at the last frame; null before the first one, which starts as it should be.
  const lastLevel = useRef<{ levels: Levels; at: number } | null>(null);
  // Where the next Preview starts: the playhead was put there (Jakub, 31 Dec: "i wanna start from that spot not the beginning").
  const placed = useRef<number | null>(null);
  // The offset as last asked for, so quick presses add up before the store answers.
  const offsets = useRef<Record<string, number>>({});

  // The previous take in Preview (DUB-93); null: Preview plays the current one.
  const [trying, setTrying] = useState<(PreviousTake & { url: string; wave: Uint8Array | null }) | null>(null);
  const tryRef = useRef<PreviousTake | null>(null);
  // Played from Takes: a take that is asked for is always heard.
  const wantTake = useRef(false);
  // Counts the previous takes asked for: the last one pressed plays, however late the others' sound comes.
  const asked = useRef(0);
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
    if (p !== "preview") { tryRef.current = null; wantTake.current = false; setTrying(null); }
  };

  useEffect(() => {
    let live = true;
    Promise.all([projects.script(project.id), takes.list(project.id), takes.place?.()]).then(([s, t, place]) => {
      if (!live) return;
      setLines([...s.lines].sort((a, b) => a.startMs - b.startMs));
      setChars(s.characters);
      const seq = byCharacter(t, s.lines, s.characters);
      setAll(t);
      // The line you are on stays when only which lines are yours changed: the party ended by itself (DUB-148).
      setPicked((now) => (s.lines.some((l) => l.id === now) ? now : place ?? firstLine(seq)));
    });
    if (!clips) {
      projects.videoUrl(project.id).then((u) => live && setVideo(u), () => live && setNote(t("record.copy_missing")));
      projects.waveform(project.id).then((w) => live && setLoud(w), () => {});
      projects.originals?.(project.id).then((v) => live && setVoices(v), () => {});
    }
    return () => { live = false; };
  }, [project.id, projects, takes, clips]);

  useEffect(() => takes.onChange?.(() => void takes.list(project.id).then(setAll, () => {})), [takes, project.id]);

  useEffect(() => {
    let live = true;
    const list = async () => {
      const all = await mic.devices();
      if (live) setDevices(all);
    };
    const heardMic = async (s: MicState) => {
      if (!live) return;
      setMicState(s);
      await list();
    };
    // The live waveform draws the mic's peaks, as the saved take's waveform does (Jakub, 20 Dec: "the preview waveform is
    // different from when you stop recording"); the meter keeps the level.
    mic.open(device, (l, peak) => { if (!live) return; setLevel(l); if (phaseRef.current === "rec") heard.current.push([lastT.current, peak]); },
      (s) => {
        void heardMic(s);
        // It went away during a take: what was said so far is the take. Without a microphone the status bar says that.
        if (!live || (phaseRef.current !== "count" && phaseRef.current !== "rec")) return;
        stopRef.current();
        if (s === "allowed") setNote(t("record.mic_gone"));
      }).then(heardMic);
    const off = mic.onDevices(() => void list());
    return () => { live = false; off(); mic.close(); };
  }, [mic, device, opened]);

  // After a reload Record opens where it was (Jakub, 25 Dec: "you should resume on the take you left").
  useEffect(() => { if (picked) takes.stand?.(project.id, picked); }, [takes, project.id, picked]);

  const line = lines?.find((l) => l.id === picked) ?? null;
  useEffect(() => {
    const clip = picked && line ? clips?.(picked) : null;
    if (!clip?.peaks || !line) return;
    let live = true;
    const at = line.startMs - clip.leadMs;
    clip.peaks().then((w) => live && setClipLoud({ line: line.id, at, w }), () => {});
    return () => { live = false; };
  }, [picked, line?.startMs, clips]);
  // Where the video's time 0 is in the project's time: the clip's start, or 0 for the whole video.
  const baseOf = (id: string | null): number => {
    const l = id ? lines?.find((x) => x.id === id) : null;
    const k = l && clips ? clips(l.id) : null;
    return l && k ? l.startMs - k.leadMs : 0;
  };
  const clipNow = clips && line ? clips(line.id) : null;
  const src = clips ? clipNow?.url ?? null : video;
  // The address that couldn't be played (DUB-178): nothing plays or records without its video.
  const [broken, setBroken] = useState<string | null>(null);
  const cantPlay = src !== null && broken === src;
  const canPlay = src !== null && !cantPlay;
  const mine = all.find((t) => t.line === picked) ?? null;
  const hasTake = mine?.startMs != null;
  // Kept before this page was loaded: the host has it, its sound isn't here (DUB-123).
  const done = hasTake || mine?.state === "kept";
  const c = line ? cue(line) : null;
  const character = line?.character ?? null;
  useEffect(() => {
    setOthers(null);
    if (clips || !character || !projects.without) return;
    let live = true;
    projects.without(project.id, character).then((u) => live && setOthers(u), () => {});
    return () => { live = false; };
  }, [project.id, projects, clips, character]);

  useEffect(() => {
    const clip = picked ? clips?.(picked) : null;
    if (!clip) return;
    let live = true, made: string[] = [];
    clipSounds(clip.url).then((own) => {
      if (!own) return;
      made = [own.without, own.voice];
      if (live) setClipOwn({ line: picked!, ...own });
      else made.forEach((u) => URL.revokeObjectURL(u));
    }, () => {});
    return () => { live = false; setClipOwn(null); made.forEach((u) => URL.revokeObjectURL(u)); };
  }, [picked, clips]);
  // The line's sounds beside the video, and where in the project's time they start.
  const own = clipOwn && clipOwn.line === picked ? clipOwn : null;
  const ownVoice = !clips && line ? voices.find((v) => v.line === line.id && v.character === (line.character ?? "")) : undefined;
  const withoutUrl = clips ? own?.without ?? null : others;
  const voiceUrl = clips ? own?.voice ?? null : ownVoice?.url || null;
  const voiceFrom = ownVoice?.fromMs ?? null;
  const has = { take: hasTake, voice: !!voiceUrl };
  const chosen = choice && choice.line === picked && choice.take === hasTake ? choice.mode : null;
  const mode = modeNow(chosen, has);
  const setMode = (m: Mode) => { if (picked && canHear(m, has)) setChoice({ mode: m, line: picked, take: hasTake }); };
  const playsRef = useRef({ mode, volume, withoutUrl, voiceFrom });
  playsRef.current = { mode, volume, withoutUrl, voiceFrom };

  // The take's sound, read again for each take: its number tells it from one that starts at the very same time (always,
  // for a line at the video's start; Jakub, 22 Dec: "it only updates it when I change the screen").
  useEffect(() => {
    setTakeUrl(null);
    if (!picked || mine?.number == null) return;
    let live = true;
    takes.audioUrl(project.id, picked, mine.number).then((u) => live && setTakeUrl(u), () => {});
    return () => { live = false; };
  }, [project.id, takes, picked, mine?.number, mine?.state, mine?.normalized]);
  // Its loudness, for the take's waveform (DUB-26).
  useEffect(() => {
    setTakeWave(null);
    if (!picked || mine?.number == null || !takes.waveform) return;
    let live = true;
    takes.waveform(project.id, picked, mine.number).then((w) => live && setTakeWave(w), () => {});
    return () => { live = false; };
  }, [project.id, takes, picked, mine?.number, mine?.state, mine?.normalized]);

  const base = useRef(0);
  const seek = (ms: number) => { const v = player.current; if (v) v.currentTime = Math.max(0, (ms - base.current) / 1000); setNow(ms); };

  const halt = useCallback(() => {
    cancelAnimationFrame(frame.current);
    if (still.current) clearTimeout(still.current.timer);
    still.current = null;
    const v = player.current;
    v?.pause();
    lastLevel.current = null;
    takeEl.current?.pause();
    othersEl.current?.pause();
    voiceEl.current?.pause();
    takePlaying.current = false;
    beep?.stop();
  }, [beep]);
  useEffect(() => () => { halt(); }, [halt]);

  const pick = (id: string) => {
    if (phaseRef.current !== "ready") stop();
    setPicked(id);
    placed.current = null;
    setNote("");
    base.current = baseOf(id);
    const l = lines?.find((x) => x.id === id);
    if (l) seek(l.startMs);
  };
  // Stand at the first line once the lines are in. A layout effect, so it runs before the next click:
  // as a passive effect it could run after a quick pick and jump back to the first line (CI, 19 Dec).
  useLayoutEffect(() => { if (line && phaseRef.current === "ready") { base.current = baseOf(line.id); seek(line.startMs); } }, [lines]); // eslint-disable-line react-hooks/exhaustive-deps

  const offsetOf = (id: string) => offsets.current[id] ?? all.find((t) => t.line === id)?.offsetMs ?? 0;

  async function finishTake() {
    if (!picked) return;
    go("saving");
    halt();
    try {
      const rec = await mic.stopTake();
      if (rec.samples.length < (rec.rate * SHORTEST_MS) / 1000) {
        // After more than a moment it isn't a take called off, but a microphone that gave nothing.
        if (lastT.current - recStart.current > 1000) setNote(t("record.mic_silent"));
        go("ready");
        if (line) seek(line.startMs);
        return;
      }
      // Only told: the take counts as any other (Jakub, 24 Dec: "do not detect silent takes. you can just give notification").
      if (!rec.samples.some((x) => Math.abs(x) > SILENT)) notify({ kind: "warn", title: t("record.silent"), key: "silent-take" });
      const now = await takes.save(project.id, picked, recStart.current, rec, normalizeNext);
      delete offsets.current[picked];
      setAll(now);
    } catch (e) {
      setNote(t("record.save_failed", { reason: reason(e) }));
    }
    go("ready");
  }

  /** What plays now. A recording never has the voice it replaces (Jakub, 31 Dec: "it should automatically switch to a mode
   *  without your character voice"), and a take played from Takes is heard whatever is picked. */
  const playing = (): Mode => {
    const { mode } = playsRef.current;
    return phaseRef.current !== "preview" || (wantTake.current && !MODES[mode].take) ? "dubbed" : mode;
  };

  /** Silent also where a page can't set the volume (an iPhone). */
  const sound = (a: HTMLMediaElement, level: number) => {
    a.volume = level * playsRef.current.volume;
    a.muted = a.volume === 0;
  };

  /** Keeps a sound beside the video in step with it, at `ms` of its own time. */
  function follow(a: HTMLAudioElement, ms: number) {
    // It can end before the video does. There it stays silent: put right or played on every frame, it froze the page on
    // the Mac (DUB-190). Its length isn't a number until it has loaded.
    const endMs = a.duration * 1000;
    if (ms < 0 || ms > endMs) return a.pause();
    if (ms > endMs - OUT_OF_STEP_MS) return;
    if (Math.abs(a.currentTime * 1000 - ms) > OUT_OF_STEP_MS) a.currentTime = ms / 1000;
    if (a.paused) void a.play();
  }

  /** Plays the sounds of the mode at `t`, as loud as they should be. Between them over LEVEL_FADE_MS of the video, not at
   *  once, so the line's edges don't click (Jakub, 21 Dec 01:15). */
  function mix(t: number, during: boolean) {
    const v = player.current, without = othersEl.current, voice = voiceEl.current;
    if (!v) return;
    const { withoutUrl, voiceFrom } = playsRef.current;
    const mode = playing();
    const want = levels(mode, during, !!(without && withoutUrl));
    const was = lastLevel.current;
    const now = was ? toward(was.levels, want, Math.min(1, Math.abs(t - was.at) / LEVEL_FADE_MS)) : want;
    lastLevel.current = { levels: now, at: t };
    // Before the line the sound without the character plays too, silent, so it's in step when the line starts.
    if (without) { sound(without, now.without); if (mode === "dubbed") follow(without, t - base.current); else without.pause(); }
    if (voice) { sound(voice, now.voice); if (MODES[mode].voice) follow(voice, t - (voiceFrom ?? base.current)); else voice.pause(); }
    sound(v, now.video);
  }

  function loop() {
    const v = player.current;
    if (!v || !c) return;
    if (still.current) {
      setNow(still.current.firstMs - Math.max(0, still.current.until - performance.now()));
      frame.current = requestAnimationFrame(loop);
      return;
    }
    const t = v.currentTime * 1000 + base.current;
    lastT.current = t;
    setNow(t);
    const p = phaseRef.current;
    // The still first frame can end before the video is there: the take waits for it (DUB-178).
    if (p === "count" && t >= c.recordMs && v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      recStart.current = Math.round(t);
      heard.current = [];
      // A beep the sound was late for must not end up in the take.
      beep?.stop();
      mic.startRecording();
      go("rec");
    }
    mix(t, phaseRef.current === "rec" || (p === "preview" && t >= c.recordMs && t < c.stopMs));
    if (phaseRef.current === "rec" && (t >= c.stopMs || v.ended)) return void finishTake();
    if (p === "preview") {
      const other = tryRef.current;
      const at = other ? other.startMs + other.offsetMs : mine?.startMs != null ? mine.startMs + offsetOf(mine.line) : null;
      const a = takeEl.current;
      const audible = MODES[playing()].take;
      if (a) sound(a, 1);
      if (!audible && takePlaying.current) { a?.pause(); takePlaying.current = false; }
      if (a && audible && at != null && !takePlaying.current && t >= at - 1 && t < c.stopMs) {
        a.currentTime = Math.max(0, (t - at) / 1000);
        // Moved again before it began to play: the next frame plays it from there.
        a.play().catch(() => {});
        takePlaying.current = true;
      }
      if (t >= c.stopMs + 500 || v.ended) { halt(); go("ready"); return; }
    }
    frame.current = requestAnimationFrame(loop);
  }

  function start(p: "count" | "preview", from = c?.fromMs ?? 0) {
    if (!c || !player.current) return;
    halt();
    setNote("");
    placed.current = null;
    seek(from);
    go(p);
    const firstMs = Math.max(from, base.current);
    mix(firstMs, p === "preview" && firstMs >= c.recordMs && firstMs < c.stopMs);
    const missing = p === "count" ? PRE_ROLL_MS - (c.recordMs - firstMs) : 0;
    if (missing > 0) return standStill(firstMs, missing);
    void player.current?.play();
    frame.current = requestAnimationFrame(loop);
  }

  /** Counts down `ms` on the first frame, then plays. A timer ends it: a hidden page draws no frames (DUB-92). */
  function standStill(firstMs: number, ms: number) {
    // Safari only plays later, from the timer, a video that a press has already played.
    player.current?.play().catch(() => {});
    player.current?.pause();
    othersEl.current?.pause();
    const timer = setTimeout(() => {
      still.current = null;
      cancelAnimationFrame(frame.current);
      void player.current?.play();
      loop();
    }, ms);
    still.current = { firstMs, until: performance.now() + ms, timer };
    loop();
  }

  const canRecord = micState === "allowed" && !!line && canPlay;
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  // The mic stays on for the whole take, and just back in the app it is still turning on (DUB-92).
  const record = () => {
    if (!canRecord || phaseRef.current !== "ready") return;
    beep?.ready();
    const turning = mic.hold(true);
    if (!turning) return start("count");
    // Safari only plays later, once the microphone is on, a video that a press has already played.
    player.current?.play().catch(() => {});
    player.current?.pause();
    void turning.then((s) => {
      if (phaseRef.current !== "ready") return;
      if (s === "allowed" && pickedRef.current === picked && player.current) return start("count");
      void mic.hold(false);
      setMicState(s);
    });
  };
  // Retake only takes the take away (Jakub, 26 Dec: "pressing retake should first erase current take so you can hear clear
  // preview and then force you to press play again"): the button is Record again, and that one records.
  async function retake() {
    if (!picked || !canRecord || phaseRef.current !== "ready") return;
    try {
      const t = await takes.clear(project.id, picked);
      delete offsets.current[picked];
      setAll(t);
    } catch (e) {
      setNote(t("record.save_failed", { reason: reason(e) }));
    }
  }
  const recordOrRetake = () => { if (done) void retake(); else record(); };
  // Plays the line, with your take when there is one (DUB-26: also before recording).
  const play = (asked: boolean) => {
    if (!line || !canPlay || phaseRef.current !== "ready") return;
    wantTake.current = asked;
    start("preview", placed.current ?? undefined);
  };
  const preview = () => play(false);

  // A previous take, without going back to it (DUB-93).
  async function previewOther(take: PreviousTake) {
    if (!picked || !canPlay || phaseRef.current === "count" || phaseRef.current === "rec" || phaseRef.current === "saving") return;
    if (phaseRef.current === "preview") stop();
    const ask = ++asked.current;
    try {
      const [url, wave] = await Promise.all([
        takes.audioUrl(project.id, picked, take.number),
        takes.waveform?.(project.id, picked, take.number).catch(() => null) ?? null,
      ]);
      if (ask !== asked.current || phaseRef.current !== "ready" || pickedRef.current !== picked) return;
      tryRef.current = take;
      setTrying({ ...take, url, wave });
      wantTake.current = true;
      start("preview");
    } catch (e) {
      setNote(t("record.play_failed", { reason: reason(e) }));
    }
  }

  // Goes back to a previous take (Jakub, 23 Dec: "if anyone presses record again by accident ... they can go back").
  async function useTake(number: number) {
    if (!picked) return;
    if (phaseRef.current === "preview") stop();
    if (phaseRef.current !== "ready") return;
    try {
      const t = await takes.use(project.id, picked, number);
      delete offsets.current[picked];
      setAll(t);
    } catch (e) {
      setNote(t("record.save_failed", { reason: reason(e) }));
    }
  }

  // Pressing the tracks moves the playhead, during a preview too (DUB-29); the take catches up on the next frame.
  const jump = (e: React.PointerEvent<HTMLElement>) => {
    if (!c || phaseRef.current === "count" || phaseRef.current === "rec" || phaseRef.current === "saving") return;
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return;
    const ms = Math.round(Math.max(c.fromMs, Math.min(c.stopMs, c.fromMs + ((e.clientX - r.left) / r.width) * span)));
    takeEl.current?.pause();
    takePlaying.current = false;
    if (phaseRef.current === "ready") placed.current = ms;
    seek(ms);
  };

  function stop() {
    // Stop while recording ends the take and keeps it (DUB-26).
    if (phaseRef.current === "rec") return void finishTake();
    if (phaseRef.current === "count") void mic.hold(false);
    halt();
    go("ready");
    placed.current = null;
    if (line) seek(line.startMs);
  }

  const stopRef = useRef(stop);
  stopRef.current = stop;

  const taking = () => phaseRef.current === "count" || phaseRef.current === "rec";
  // A hidden page draws no frames: the video's own clock moves the take on, so it ends on time (DUB-92).
  const onClock = () => { if (taking()) { cancelAnimationFrame(frame.current); loop(); } };
  // Stopped from outside (a browser in the background, a media key): the take ends here.
  const onPaused = () => { if (taking() && !still.current && player.current?.paused) stop(); };

  const move = (ms: number) => {
    if (!picked || !hasTake) return;
    const to = Math.max(-MOVE_MS, Math.min(MOVE_MS, ms));
    offsets.current[picked] = to;
    // In a Preview of this take it plays again, with the take in its new place (Jakub, 26 Dec).
    if (phaseRef.current === "preview" && !tryRef.current) start("preview");
    setAll((a) => a.map((t) => (t.line === picked ? { ...t, offsetMs: to } : t)));
    takes.move(project.id, picked, to).then(setAll, (e) => setNote(t("record.save_failed", { reason: reason(e) })));
  };

  // Match original volume (DUB-64, Jakub 21 Dec 16:11): the take's own when it has one, else what the next take gets.
  const normalizeOn = hasTake && takes.normalize ? !!mine?.normalized : normalizeNext;
  const normalize = (on: boolean) => {
    setNormalizeNext(on);
    if (!picked || !hasTake || !takes.normalize) return;
    takes.normalize(project.id, picked, on).then(setAll, (e) => setNote(t("record.save_failed", { reason: reason(e) })));
  };

  // The lines left for later that Record came back to: each is offered once before Finish (DUB-123).
  const offered = useRef(new Set<string>());
  const after = (t: LineTake[], from: string) => {
    const n = nextLine(byCharacter(t, lines ?? [], chars), from, offered.current);
    if (n) {
      if (t.find((x) => x.line === n)?.state === "later") offered.current.add(n);
      // With one character shown, the list moves on with the next one.
      const who = lines?.find((l) => l.id === n)?.character ?? "";
      if (only && who && who !== only) setOnly(who);
      pick(n);
    }
    return n;
  };

  async function keepAndGo() {
    if (!picked || !canGoOn || phaseRef.current !== "ready") return;
    try {
      // A line left for later again has nothing to keep.
      const t = hasTake ? await takes.keep(project.id, picked) : all;
      setAll(t);
      if (!after(t, picked)) onDone();
    } catch (e) {
      setNote(t("record.save_failed", { reason: reason(e) }));
    }
  }

  async function later() {
    if (!picked || phaseRef.current !== "ready") return;
    offered.current.delete(picked);
    try {
      const t = await takes.later(project.id, picked, mine?.state !== "later");
      setAll(t);
      if (mine?.state !== "later") after(t, picked);
    } catch (e) {
      setNote(t("record.save_failed", { reason: reason(e) }));
    }
  }

  // Keys from the canvas: R record, L later, Space preview or stop it, Enter next, Esc stop recording, , and . move the take.
  // They rest only while something is typed, in an open list or menu, and behind a question (DUB-123).
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  // Tab brought the focus where it is, so a control there keeps its own Space and Enter; after a click they are Record's.
  const tabbed = useRef(false);
  keys.current = (e) => {
    if (e.key === "Tab") tabbed.current = true;
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    if (document.querySelector("[aria-modal=true]")) return;
    const on = e.target instanceof HTMLElement ? e.target : null;
    if (on?.closest("[role=listbox], [role=menu], [role=dialog]")) return;
    // A slider or a bar between two areas moves with these.
    if (/^(Arrow|Home$|End$|Page)/.test(e.key) && on?.closest("input[type=range], [role=separator]")) return;
    const own = tabbed.current && !!on && ((e.key === " " && on.matches("input, [aria-haspopup]")) || (e.key === "Enter" && on.matches("button, a") && !on.matches("[aria-current=step]")));
    if (own) return;
    const busy = phaseRef.current === "count" || phaseRef.current === "rec";
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === "Escape" && busy) stop();
    else if (busy) return;
    // Asks first, so a stray press loses nothing (Jakub, 22 Dec: "add a shortcut to that (escape or something)").
    else if (k === "Escape" && escAsks && phaseRef.current === "ready") setAskEarly(true);
    else if (k === "ArrowDown" || k === "ArrowUp") {
      const ids = shown.map((l) => l.id);
      const i = ids.indexOf(picked ?? "");
      const to = ids[Math.max(0, Math.min(ids.length - 1, i + (k === "ArrowDown" ? 1 : -1)))];
      if (to && to !== picked) pick(to);
    }
    else if (k === "r") { if (!e.repeat) recordOrRetake(); }
    else if (k === "l") void later();
    // Jakub, 26 Dec: "pausing the preview should also be space button (not escape)".
    else if (k === " ") { if (!e.repeat) { if (phaseRef.current === "preview") stop(); else preview(); } }
    else if (k === "Enter") void (finishing ? canFinish && finish(onDone) : keepAndGo());
    else if (k === ",") move(offsetOf(picked ?? "") - STEP_MS);
    else if (k === ".") move(offsetOf(picked ?? "") + STEP_MS);
    else return;
    e.preventDefault();
    // The control clicked last lets go, or Space would press it too when it comes up.
    if (k === " " && on?.matches("button, input")) on.blur();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    const pressed = () => { tabbed.current = false; };
    addEventListener("keydown", on);
    addEventListener("pointerdown", pressed, true);
    return () => { removeEventListener("keydown", on); removeEventListener("pointerdown", pressed, true); };
  }, []);

  // The list: every line, or one character's (DUB-26).
  const shown = useMemo(() => (lines ?? []).filter((l) => !only || l.character === only), [lines, only]);
  const filter = (id: string) => {
    setOnly(id);
    if (!id || lines?.find((l) => l.id === picked)?.character === id) return;
    const theirs = byCharacter(all, lines ?? [], chars).filter((t) => lines?.find((l) => l.id === t.line)?.character === id);
    const to = (theirs.find((t) => t.state !== "kept") ?? theirs[0])?.line;
    if (to) pick(to);
  };
  // Finish early: lines with no take keep the original voice; a take not yet kept is kept (Jakub, 17 Dec 12:42).
  const untaken = all.filter((t) => !taken(t)).length;
  // Every line has a take: Finish your takes keeps them all and goes to everyone's progress (Jakub, 17 Dec 23:54).
  const allTaken = all.length > 0 && untaken === 0;
  // Nothing else needs a take: Next line becomes Finish (Jakub, 18 Dec 03:56). Lines left for later come back first,
  // once each (DUB-123).
  const finishing = picked != null && all.every((t) => t.line === picked || (t.state === "later" ? offered.current.has(t.line) : taken(t)));
  // This line needs nothing more: it has a take, or it's left for later.
  const canGoOn = done || mine?.state === "later";
  const canFinish = allTaken || canGoOn;
  // Finish early is always there, alone and for a party's host (Jakub, 25 Dec: "It should be always visible for host and
  // should warn if there are still lines to record"). With nothing left it goes on without asking.
  const hasEarly = !party || !!host;
  const missing = untaken + (host?.playersLeft ?? 0);
  const escAsks = hasEarly && all.length > 0 && missing > 0;
  const finishEarly = () => finish(host?.end ?? onDone);
  async function finish(then: () => void) {
    setAskEarly(false);
    try {
      for (const t of all.filter(waits)) await takes.keep(project.id, t.line);
      then();
    } catch (e) {
      setNote(t("record.finish_failed", { reason: reason(e) }));
    }
  }
  const charOf = (l: Line | null) => (l ? chars.find((x) => x.id === l.character) ?? null : null);
  const who = charOf(line);
  const busy = phase === "count" || phase === "rec";
  const count = phase === "count" && c ? countdown(c, now) : null;
  // One beep as each number appears (DUB-143). The video may start a hair before the 3, which shows no number for a
  // frame: the 3 that comes back is the same one.
  const beeped = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== "count") beeped.current = null;
    else if (count != null && count !== beeped.current) { beeped.current = count; beep?.beep(); }
  }, [phase, count, beep]);
  const offset = picked ? offsetOf(picked) : 0;
  // The character you record is the accent here: the sliders, the take, the picked line, the main button (DUB-26). The rest
  // stays as on other screens (Jakub, 22 Dec: "It should be used as accent color").
  const tint = who ? { "--who": who.colour, "--accent": who.colour, "--link": who.colour, "--on-accent": textOn(who.colour) } as React.CSSProperties : undefined;

  // The tracks show the cue: pre-roll, the line and the tail.
  const span = c ? Math.max(1, c.stopMs - c.fromMs) : 1;
  const at = (ms: number) => `${((ms - (c?.fromMs ?? 0)) / span) * 100}%`;
  // The voice you replace, where the line has one of its own: from the clip in a party, else from the project.
  const said = (v: OriginalVoice) => v.character === (character ?? "");
  const voice = !line ? null
    : clipNow ? (clipNow.voice?.length ? () => fifty(clipNow.voice!, line.startMs - clipNow.leadMs) : null)
    : voices.some((v) => v.line === line.id && said(v)) ? () => voices.filter(said).flatMap((v) => [...fifty(v.wave, v.fromMs)]) : null;
  const everyone = clipLoud && clipLoud.line === picked ? () => fifty(clipLoud.w, clipLoud.at) : loud ? () => fifty(loud, 0) : null;
  const original = voice || everyone;
  const takeFrom = mine?.startMs != null ? mine.startMs + offset : null;
  // A take's sound where it plays, up to where the line's cue stops.
  const soundOf = (t: { startMs: number; offsetMs: number }, w: Uint8Array) =>
    c ? fifty(w, t.startMs + t.offsetMs, Math.ceil(Math.max(1, c.stopMs - t.startMs) / 20) + 1) : [];
  // Your take, at rest until there's sound: the saved one, or live as you record.
  const take = () => phase === "rec" ? asHeard(heard.current)
    // The one in Preview while it plays (Jakub, 23 Dec: "replace the waveform with the one you were previewing").
    : trying ? (trying.wave ? soundOf(trying, trying.wave) : [])
    : takeWave && mine?.startMs != null ? soundOf({ startMs: mine.startMs, offsetMs: offset }, takeWave) : [];
  const current: PreviousTake | null = mine?.number != null && mine.startMs != null ? { number: mine.number, startMs: mine.startMs, offsetMs: offset } : null;
  /** How far across the tracks the playhead is, 0 to 1. */
  const head = c ? Math.max(0, Math.min(1, (now - c.fromMs) / span)) : 0;
  const inPreview = phase === "preview" ? { number: trying?.number ?? mine?.number ?? 0, at: head } : null;
  const previewTake = (t: PreviousTake) => {
    if (t.number !== mine?.number) return void previewOther(t);
    if (phaseRef.current === "preview") stop();
    play(true);
  };
  const waveOf = async (t: PreviousTake) => { const w = await takes.waveform!(project.id, picked!, t.number); return () => soundOf(t, w); };
  const chooseMic = (id: string) => { setNote(""); setDevice(id || null); onMic?.(id || null); };

  return {
    project, party, hasEarly, onDone, lines, chars, all, only, filter, shown, picked, pick, line, who, tint,
    phase, busy, now, count, src, cantPlay, canPlay, c, span, at, head,
    mine, done, hasTake, canGoOn, finishing, canFinish, untaken, missing, escAsks, askEarly, setAskEarly, finishEarly,
    original, mode, setMode, has, volume, setVolume, toggleMute, take, takeFrom, offset, normalizeOn, current, playing: inPreview,
    media: { player, takeEl, othersEl, voiceEl, takeUrl: trying?.url ?? takeUrl, others: withoutUrl, voice: voiceUrl, onClock, onPaused,
      // Ends what was going on; what was said so far stays the take.
      onError: () => { if (phaseRef.current !== "ready" && phaseRef.current !== "saving") stop(); setBroken(src); },
      // A new clip loads from its start; stand at the line again.
      onLoadedMetadata: () => { if (clips && line && phaseRef.current === "ready") seek(line.startMs); } },
    jump, stop, preview, previewTake, useTake, waveOf, recordOrRetake, canRecord, later, keepAndGo, finish: () => finish(onDone), move, normalize,
    micState, level, device, devices, chooseMic, note, tryMic: () => setOpened((n) => n + 1),
  };
}
