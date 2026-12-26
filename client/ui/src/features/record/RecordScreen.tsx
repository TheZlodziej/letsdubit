// P3 Record for the host dubbing alone (DUB-11): pick a line, count in, record, listen, keep or redo.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { BeepPort, Character, Line, LineTake, MicDevice, MicPort, MicState, OriginalVoice, PreviousTake, Project, ProjectsPort, TakeState, TakesPort } from "../../ports";
import { Icon } from "../../components/Icon";
import { Slider } from "../../components/Slider";
import { cantPlay as cantPlayText } from "../../components/VideoPlayer";
import { Status, type StatusName } from "../../components/Status";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { textOn } from "../../theme/theme";
import { Splitter } from "../editor/Splitter";
import { micOptions } from "../player/micOptions";
import { clock } from "../editor/script";
import { byCharacter, countdown, cue, firstLine, nextLine, PRE_ROLL_MS, taken } from "./cue";
import { WaveBars, asHeard, fifty } from "./WaveBars";
import { TakesMenu } from "./TakesMenu";
import { Select } from "../../components/Select";
import { UseDefault } from "../../components/UseDefault";
import { EndRecordingDialog } from "../session/EndRecordingDialog";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { isTyping } from "../../components/keys";
import { useNotify } from "../notifications/NotifyContext";
import { t, reason } from "../../language";

interface RecordScreenProps {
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

type Phase = "ready" | "count" | "rec" | "saving" | "preview";

/** How much of the original voice you hear during your line, 0 (none) to 1 (as it is): halfway at first
 *  (Jakub, 21 Dec 01:08: "It should be in the middle by default (so slightly turn down)"). */
const HEAR_ORIGINAL = 0.5;
/** How long the original voice takes to go down or back up at the line's edges, in the video's ms. */
const LEVEL_FADE_MS = 50;
/** How far the sound without the character may be from the video before it's put right. */
const OUT_OF_STEP_MS = 80;
const STEP_MS = 100;
/** A take stopped before this much sound is one called off: Stop came as the countdown ended (DUB-123). */
const SHORTEST_MS = 300;
/** The loudest sample of a take with nobody in it, 0 to 1: a muted microphone gives 0 or a faint hiss (DUB-123). */
const SILENT = 0.005;

const STATUS: Record<TakeState, string> = {
  todo: "status.todo",
  recorded: "status.recorded",
  kept: "common.saved",
  later: "status.later",
  moved: "status.moved",
};

const TAKE: Record<TakeState, StatusName> = { todo: "todo", recorded: "recorded", kept: "kept", later: "later", moved: "moved" };

/** It has a take that isn't kept yet, also when it's left for later (DUB-123). */
const waits = (t: LineTake) => taken(t) && t.state !== "kept";

function TakeStatus({ state }: { state: TakeState }) {
  return <span className="rec-state" data-state={state}><Status is={TAKE[state]} text={t(STATUS[state])} iconOnly /></span>;
}

const offsetText = (ms: number) => `${ms < 0 ? "−" : ms > 0 ? "+" : ""}${Math.abs(ms / 1000).toFixed(2)} s`;

export function RecordScreen({ project, projects, takes, mic, beep, deviceId = null, onMic, clips, onDone, party = false, host }: RecordScreenProps) {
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
  // Splitters (DUB-26): the tracks' height and the line list's width.
  const [tracksH, setTracksH] = useState(178);
  const [listW, setListW] = useState(300);
  const [takeWave, setTakeWave] = useState<Uint8Array | null>(null);
  // A player's Original: the loudness of the line's clip, from where the clip starts (Jakub, 17 Dec 23:54).
  const [clipLoud, setClipLoud] = useState<{ line: string; at: number; w: Uint8Array } | null>(null);
  // Each line's own voice, for an Original with only the character you record (DUB-128, Jakub, 25 Dec: "The original
  // waveform should be only of the character so you know when to start"); everyone's with its button pressed (DUB-136).
  const [voices, setVoices] = useState<OriginalVoice[]>([]);
  const [showAll, setShowAll] = useState(false);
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
  // How much of the original voice you hear during your line: a slider, right plays it, left mutes it (Jakub,
  // 21 Dec 01:08: "a slider of how much you actually wanna hear the original ... The mute was not a good idea").
  const [hear, setHear] = useState(HEAR_ORIGINAL);
  /** Match original volume for the next take (DUB-64): on at first, as you last left it. */
  const [normalizeNext, setNormalizeNext] = useState(true);
  const hearRef = useRef(HEAR_ORIGINAL);
  const lastLevel = useRef({ level: 1, at: 0 });
  hearRef.current = hear;
  const rowsBox = useRef<HTMLDivElement>(null);
  // The offset as last asked for, so quick presses add up before the store answers.
  const offsets = useRef<Record<string, number>>({});

  const othersRef = useRef<string | null>(null);
  othersRef.current = others;
  // The previous take in Preview (DUB-93); null: Preview plays the current one.
  const [trying, setTrying] = useState<(PreviousTake & { url: string; wave: Uint8Array | null }) | null>(null);
  const tryRef = useRef<PreviousTake | null>(null);
  // Counts the previous takes asked for: the last one pressed plays, however late the others' sound comes.
  const asked = useRef(0);
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
    if (p !== "preview") { tryRef.current = null; setTrying(null); }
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
    if (v) { v.pause(); v.volume = 1; }
    lastLevel.current = { level: 1, at: 0 };
    takeEl.current?.pause();
    othersEl.current?.pause();
    takePlaying.current = false;
    beep?.stop();
  }, [beep]);
  useEffect(() => () => { halt(); }, [halt]);

  const pick = (id: string) => {
    if (phaseRef.current !== "ready") stop();
    setPicked(id);
    setNote("");
    base.current = baseOf(id);
    const l = lines?.find((x) => x.id === id);
    if (l) seek(l.startMs);
  };
  // Stand at the first line once the lines are in. A layout effect, so it runs before the next click:
  // as a passive effect it could run after a quick pick and jump back to the first line (CI, 19 Dec).
  useLayoutEffect(() => { if (line && phaseRef.current === "ready") { base.current = baseOf(line.id); seek(line.startMs); } }, [lines]); // eslint-disable-line react-hooks/exhaustive-deps

  // The current line comes into view whenever it changes (DUB-29).
  useEffect(() => { rowsBox.current?.querySelector('[aria-current="step"]')?.scrollIntoView?.({ block: "nearest" }); }, [picked, only, lines]);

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
    // During your line the original voice is turned down as far as the slider says. Once the voices are split only the
    // character's voice is: the video plays at the voice's level and the sound without it makes up the rest, so the
    // music and the others stay as they are (Jakub, 21 Dec 00:14 and 01:08).
    const a = othersEl.current;
    const split = !!(a && othersRef.current);
    // It can end before the video does. There it stays silent: put right or played on every frame, it froze the page on
    // the Mac (DUB-190). Its length isn't a number until it has loaded.
    if (split && !(t > a!.duration * 1000 - OUT_OF_STEP_MS)) {
      if (Math.abs(a!.currentTime * 1000 - t) > OUT_OF_STEP_MS) a!.currentTime = t / 1000;
      if (a!.paused) void a!.play();
    }
    // Over FADE_MS of the video, not at once, so the line's edges don't click (Jakub, 21 Dec 01:15).
    const was = lastLevel.current;
    const step = Math.min(1, Math.abs(t - was.at) / LEVEL_FADE_MS);
    const under = (inLine: boolean) => {
      const want = inLine ? hearRef.current : 1;
      const level = was.level + Math.max(-step, Math.min(step, want - was.level));
      lastLevel.current = { level, at: t };
      v.volume = level;
      if (split) a!.volume = 1 - level;
    };
    // Before the line both play, the sound without the character silent, so nothing is heard twice.
    if (phaseRef.current === "count") under(false);
    if (phaseRef.current === "rec") {
      under(true);
      if (t >= c.stopMs || v.ended) return void finishTake();
    }
    if (p === "preview") {
      const other = tryRef.current;
      const at = other ? other.startMs + other.offsetMs : mine?.startMs != null ? mine.startMs + offsetOf(mine.line) : null;
      const a = takeEl.current;
      if (a && at != null && !takePlaying.current && t >= at - 1 && t < c.stopMs) {
        a.currentTime = Math.max(0, (t - at) / 1000);
        // Moved again before it began to play: the next frame plays it from there.
        a.play().catch(() => {});
        takePlaying.current = true;
      }
      // Before the first take too (Jakub, 22 Dec: "original voice mute slider does not work before first take").
      under(t >= c.recordMs && t < c.stopMs);
      if (t >= c.stopMs + 500 || v.ended) { halt(); go("ready"); return; }
    }
    frame.current = requestAnimationFrame(loop);
  }

  function start(p: "count" | "preview") {
    if (!c || !player.current) return;
    halt();
    setNote("");
    seek(c.fromMs);
    go(p);
    const firstMs = Math.max(c.fromMs, base.current);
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
  const preview = () => { if (line && canPlay && phaseRef.current === "ready") start("preview"); };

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
    seek(ms);
  };

  function stop() {
    // Stop while recording ends the take and keeps it (DUB-26).
    if (phaseRef.current === "rec") return void finishTake();
    if (phaseRef.current === "count") void mic.hold(false);
    halt();
    go("ready");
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
    const to = Math.max(-2000, Math.min(2000, ms));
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
  // The main button is the next thing to do: Record, then going on (DUB-165).
  const main = canGoOn ? "btn" : "btn pri", onward = canGoOn ? "btn pri" : "btn";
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
  const original = (!showAll && voice) || everyone;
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

  return (
    <div className="rec">
      <div className="rec-body" style={tint}>
        <main className="rec-main">
          <div className="stage rec-stage">
            {cantPlay && <p role="alert">{cantPlayText()}</p>}
            {src && !cantPlay && <video ref={player} src={src} preload="auto" aria-label={t("record.video_of", { name: project.name })} onTimeUpdate={onClock} onPause={onPaused}
              // Ends what was going on; what was said so far stays the take.
              onError={() => { if (phaseRef.current !== "ready" && phaseRef.current !== "saving") stop(); setBroken(src); }}
              // A new clip loads from its start; stand at the line again.
              onLoadedMetadata={() => { if (clips && line && phaseRef.current === "ready") seek(line.startMs); }} />}
            {count != null && <div className="rec-count"><span role="timer" aria-label={t("record.countdown")}>{count}</span></div>}
            {phase === "rec" && <span className="rec-badge"><span aria-hidden="true" />{t("record.rec")}</span>}
            {who && <span className="rec-who"><span aria-hidden="true" className="rec-who-dot" />{who.name}</span>}
            {line && !cantPlay && <span className="stage-subs"><span className="stage-sub">{line.text}</span></span>}
          </div>
          <Splitter label={t("record.resize_video")} axis="y" sign={-1} value={tracksH} min={184} max={400} onChange={setTracksH} />
          <div className="rec-under" style={{ minHeight: tracksH }}>
          {(trying?.url ?? takeUrl) && <audio ref={takeEl} data-take src={trying?.url ?? takeUrl!} preload="auto" />}
          {others && <audio ref={othersEl} data-others src={others} preload="auto" />}
          <section aria-label={t("record.tracks")} className="rec-tracks" data-busy={phase === "count" || phase === "rec" || phase === "saving" || undefined}>
            <div className="rec-trk" data-track="subtitles"><span className="nm">{t("common.subtitles")}</span><div className="ar" onPointerDown={jump}>
              {line && c && <span className="rec-sub" style={{ left: at(line.startMs), width: `${((line.endMs - line.startMs) / span) * 100}%` }}>{line.text}</span>}
            </div></div>
            <div className="rec-trk" data-track="original"><span className="nm">{t("record.original")}
              <span className="rec-original">
                {/* A disabled button has no hover of its own: the title is around it. */}
                <span title={voice ? t("record.everyones") : t("record.only_everyone")}>
                  <button type="button" className="tp" aria-pressed={showAll || !voice} disabled={!voice} aria-label={t("record.everyones")}
                    onClick={() => setShowAll(!showAll)}><Icon name="users" /></button>
                </span>
                <Slider className="rec-level" aria-label={t("record.original_level")} min={0} max={1} step={0.05} value={hear}
                  title={t("record.original_level_hint")}
                  aria-valuetext={hear === 0 ? t("common.muted") : hear === 1 ? t("record.as_it_is") : `${Math.round(hear * 100)}%`}
                  onChange={(e) => setHear(Number(e.target.value))} />
              </span>
            </span><div className="ar" onPointerDown={jump}>
              {c && original && <WaveBars sounds={original} from={c.fromMs} span={span} faded={phase === "rec"} />}
            </div></div>
            <div className="rec-trk" data-track="take"><span className="nm who" data-take-name>{t("record.your_take")}</span><div className="ar" onPointerDown={jump}>
              {c && (phase === "rec" || takeFrom != null)
                ? <WaveBars className="rec-wave-take" sounds={take} from={c.fromMs} span={span} live={phase === "rec"} />
                : <span className="rec-none">{done ? t("common.saved") : t("record.not_recorded")}</span>}
            </div></div>
            {c && <span aria-hidden="true" className="rec-line-start" style={{ left: `calc(132px + (100% - 132px) * ${(c.recordMs - c.fromMs) / span})` }} />}
            {c && now <= c.stopMs + 500 && <span aria-hidden="true" className="rec-head" style={{ left: `calc(132px + (100% - 132px) * ${Math.max(0, Math.min(1, (now - c.fromMs) / span))})` }} />}
          </section>
          {/* Move take start shows before the first take too, off until there is one (DUB-26). */}
          <div className="rec-slip">
            <span id="take-start">{t("record.take_start")}</span>
            <div role="group" aria-labelledby="take-start" className="fld fld-mask mono rec-slip-group">
              <button type="button" className="fld-btn" disabled={!hasTake || busy} aria-label={t("record.take_earlier")} onClick={() => move(offset - STEP_MS)}><Icon name="back" /><span className="kbd">,</span></button>
              <span className="fld-sep" />
              <output data-moved={offset !== 0 || undefined}>{offsetText(offset)}</output>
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
              playing={phase === "preview" ? { number: trying?.number ?? mine?.number ?? 0, at: c ? Math.max(0, Math.min(1, (now - c.fromMs) / span)) : 0 } : null}
              from={c?.fromMs ?? 0} span={span}
              waveform={async (t) => { const w = await takes.waveform!(project.id, picked!, t.number); return () => soundOf(t, w); }}
              onPreview={(t) => void (t.number === mine?.number ? (phaseRef.current === "preview" && stop(), preview()) : previewOther(t))}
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
              <button type="button" className="btn" title={t("record.finish_early")} onClick={() => (missing > 0 ? setAskEarly(true) : void finishEarly())} disabled={!all.length || phase !== "ready"}>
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
                onChange={(v) => { setNote(""); setDevice(v || null); onMic?.(v || null); }} options={micOptions(devices)} />
            )}
          </div>
        </>}
        messages={[
          (micState === "blocked" || micState === "missing") && message("err",
            micState === "blocked" ? t("record.mic_blocked") : t("record.no_mic"),
            // Leaving for Settings would end the game (DUB-148).
            <button type="button" className="tb" onClick={() => setOpened((n) => n + 1)}><Icon name="retry" />{t("common.try_again")}</button>),
          ...errors(note),
        ]}>
        {busy || phase === "preview"
          ? <button type="button" className={busy ? "btn del" : "btn"} onClick={stop}><Icon name="stop" />{t("common.stop")}<span className="kbd">{busy ? "Esc" : t("record.space")}</span></button>
          : <>
              <button type="button" className="btn" title={t("record.later")} aria-pressed={mine?.state === "later"} data-flagged={mine?.state === "later" || undefined} onClick={() => void later()} disabled={!line || phase !== "ready"}>
                <Icon name="later" /><span className="btn-t">{t("record.later")}</span><span className="kbd">L</span></button>
              <button type="button" className={main} data-record style={canGoOn ? undefined : tint} title={done ? t("record.retake") : t("record.record")} onClick={recordOrRetake} disabled={!canRecord || phase !== "ready"}>
                <Icon name={done ? "retry" : "record"} /><span className="btn-t">{done ? t("record.retake") : t("record.record")}</span><span className="kbd">R</span></button>
              <button type="button" className="btn" title={t("record.preview")} onClick={preview} disabled={!line || !canPlay || phase !== "ready"}>
                <Icon name="play" /><span className="btn-t">{t("record.preview")}</span><span className="kbd">{t("record.space")}</span></button>
              {finishing
                ? <button type="button" className={onward} style={canGoOn ? tint : undefined} onClick={() => void finish(onDone)} disabled={!canFinish || phase !== "ready"}>
                    <Icon name="finish" />{t("record.finish")}<span className="kbd">Enter</span></button>
                : <button type="button" className={onward} style={canGoOn ? tint : undefined} onClick={() => void keepAndGo()} disabled={!canGoOn || phase !== "ready"}>
                    <Icon name="next-line" />{t("record.next")}<span className="kbd">Enter</span></button>}
            </>}
      </StatusBar>
      {askEarly && host && <EndRecordingDialog left={missing} early onYes={() => void finishEarly()} onNo={() => setAskEarly(false)} />}
      {askEarly && !host && (
        // Asked only with lines missing, so it's red as End recording is (DUB-195).
        <ConfirmDialog kind="warn" title={t("record.finish_ask")} yes={t("record.finish")} no={t("common.keep_recording")} onYes={() => void finishEarly()} onNo={() => setAskEarly(false)}>
          {t("record.no_take_yet", { n: untaken })}
        </ConfirmDialog>
      )}
    </div>
  );
}
