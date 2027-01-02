// P3 Record (DUB-11): pick a line, count in, record, listen, keep or redo. The wide and the phone view show it (DUB-197).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { BeepPort, Character, Line, LineTake, MicDevice, MicPort, MicState, OriginalVoice, PreviousTake, Project, ProjectsPort, TakesPort } from "../../ports";
import { textOn } from "../../theme/theme";
import { byCharacter, countdown, cue, firstLine, nextLine, PRE_ROLL_MS, taken } from "./cue";
import { asHeard, fifty } from "./WaveBars";
import { playable } from "./clipSounds";
import { follow, sound, stands, starts } from "./beside";
import { AFTER_MS, LEAD_MS, placed as placeTake, VideoClock } from "./timing";
import { levels, PARTS, toward, type Levels, type Part } from "./hearing";
import { onlyMutes, useLevel, type Level } from "./useLevel";
import { isTyping } from "../../components/keys";
import { useMicPick, type OnMic } from "../player/useMicPick";
import type { MicNow } from "../player/useMicMessages";
import type { PageLink } from "../join/partyLink";
import { t, reason } from "../../language";
import { isSilent } from "../../silent";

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
  /** Its name. */
  deviceName?: string | null;
  /** A mic picked here (Jakub, 17 Dec 23:54): the app remembers it. */
  onMic?: OnMic;
  /** The party's page, for a browser that can't record. */
  link?: PageLink;
  /** A player in a party (DUB-12): each line plays from its own clip, which starts `leadMs` before the line. */
  clips?: (line: string) => { url: string; leadMs: number; peaks?: () => Promise<Uint8Array>; voice?: Uint8Array } | null;
  /** Finish: back to the Lobby. */
  onDone: () => void;
  /** In a party (DUB-37): Progress goes back to everyone's, keeping takes not kept yet. Only its host has Finish early. */
  party?: boolean;
  /** Hosting that party (DUB-134): Finish early ends the recording for everyone. */
  host?: { /** Lines the players have no take for yet. */ playersLeft: number; end: () => void;
    /** What ending waits for, "" when nothing, and who is recording a line right now (DUB-219). */ waiting?: string; taking?: string[] };
  /** Set while Record is open: what leaving the page has to know (DUB-213). */
  going?: React.RefObject<Going | null>;
  /** The line to open (DUB-220), and what to say once it is. */
  open?: string | null;
  onOpened?: () => void;
  /** Record opened, or it was left and what was said last is kept: `said` when a take was being made then. */
  onAtRecord?: (on: boolean, said?: boolean) => void;
  /** A line is being recorded, or no longer (DUB-219). */
  onTaking?: (on: boolean) => void;
}

/** A take being made: the countdown, the recording or its saving. */
export interface Going { on: () => boolean; /** Ends it, and keeps what was said. */ stop: () => void }

export type Phase = "ready" | "count" | "rec" | "saving" | "preview";

/** How long the original voice takes to go down or back up at the line's edges, in the video's ms. */
const LEVEL_FADE_MS = 50;
/** Preview goes on this long after the line's cue. */
const PREVIEW_TAIL_MS = 500;
export const STEP_MS = 100;
/** How far a take can be moved, either way. */
export const MOVE_MS = 2000;
/** A take stopped before this much sound is one called off: Stop came as the countdown ended (DUB-123). */
const SHORTEST_MS = 300;
/** How long Record is off after a countdown gave up: a little longer than `CHANGED_MS` in PhoneScreen. */
const GAVE_UP_MS = 700;
/** A video held where it is this long won't go on. One that waits for its file usually does sooner. */
const STUCK_MS = 5_000;

/** It has a take that isn't kept yet, also when it's left for later (DUB-123). */
const waits = (t: LineTake) => taken(t) && t.state !== "kept";

export type Recorder = ReturnType<typeof useRecord>;

/** The lines, the takes, the microphone and what plays now. */
export function useRecord({ project, projects, takes, mic, beep, deviceId = null, deviceName, onMic, link, clips, onDone, party = false, host, going, open, onOpened, onAtRecord, onTaking }: RecordProps) {
  // Changing the mic while dubbing (Jakub, 17 Dec 23:54).
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const pickMic = useMicPick({ id: deviceId, name: deviceName }, devices, onMic);
  const { device } = pickMic;
  const micRefused = useRef(pickMic.refused);
  micRefused.current = pickMic.refused;
  // Goes up to open the same microphone once more (DUB-148).
  const [opened, setOpened] = useState(0);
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
  // Leaving a party's Record (Back to the lobby) keeps takes not kept yet, as Finish early did (DUB-37). So does the host
  // ending the game, and what is being said then is a take too (DUB-213).
  const latest = useRef<LineTake[]>([]);
  latest.current = all;
  const lastTake = useRef<() => Promise<string | null>>(async () => null);
  const atRecord = useRef(onAtRecord);
  atRecord.current = onAtRecord;
  useEffect(() => {
    if (!party) return;
    atRecord.current?.(true);
    return () => {
      const keep = (line: string) => takes.keep(project.id, line);
      const kept = latest.current.filter(waits).map((t) => keep(t.line));
      const last = lastTake.current().then(async (line) => { if (line) await keep(line); return !!line; });
      void Promise.allSettled([last, ...kept]).then(([said]) => atRecord.current?.(false, said.status === "fulfilled" && said.value === true));
    };
  }, [party, takes, project.id]);
  const [picked, setPicked] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("ready");
  const [now, setNow] = useState(0);
  const [micState, setMicState] = useState<MicState | null>(null);
  // Record was pressed and the microphone isn't on yet: the browser can be asking again.
  const [turningOn, setTurningOn] = useState(false);
  // The last take has no sound (DUB-221).
  const [silent, setSilent] = useState(false);
  const [level, setLevel] = useState(0);
  const [note, showNote] = useState("");
  // The browser stopped the take because its page or app was left (DUB-219).
  const [stoppedAway, setStoppedAway] = useState(false);
  const setNote = (text: string) => { showNote(text); setStoppedAway(false); };
  const [video, setVideo] = useState<string | null>(null);
  const [takeUrl, setTakeUrl] = useState<string | null>(null);
  const [loud, setLoud] = useState<Uint8Array | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const takeEl = useRef<HTMLAudioElement>(null);
  // The picked line's background, its character and the other voices, played instead of the video's sound once the voices
  // are split (Jakub, 1 Jan: "sliders for everything"). They start at `fromMs` of the project.
  const [sounds, setSounds] = useState<{ line: string; fromMs: number; urls: Record<Part, string> } | null>(null);
  const soundEls = useRef<Partial<Record<Part, HTMLAudioElement | null>>>({});
  const phaseRef = useRef<Phase>("ready");
  const frame = useRef(0);
  const recStart = useRef(0);
  /** Goes up with everything that starts or ends on the video: a take that is saved meanwhile leaves that alone (DUB-213). */
  const turn = useRef(0);
  const clock = useRef(new VideoClock());
  /** When recording began, on the page's clock. */
  const recPage = useRef(0);
  const saving = useRef<Promise<string | null>>(Promise.resolve(null));
  // The countdown before there is any video to play: the first frame stands still until `until` (DUB-100).
  const still = useRef<{ firstMs: number; until: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  // The mic's level while recording, for the live waveform (Jakub, 17 Dec 01:17).
  const heard = useRef<[number, number][]>([]);
  // The video time the last frame saw, to place each mic level (DUB-29).
  const lastT = useRef(0);
  // Background, character, other voices. Jakub, 1 Jan: "im thinking do 100-50-75%".
  const [firstVoice] = useState(() => (onlyMutes() ? 0 : 0.5));
  const loudness = {
    background: useLevel(1, "letsdubit.record.background"),
    voice: useLevel(firstVoice, "letsdubit.record.voice"),
    others: useLevel(0.75, "letsdubit.record.others"),
    /** The whole sound of a line whose voices aren't split. */
    video: useLevel(1, "letsdubit.record.original"),
  };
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
      setMicState(micRefused.current(s) ? null : s);
      await list();
    };
    // The live waveform draws the mic's peaks, as the saved take's waveform does (Jakub, 20 Dec: "the preview waveform is
    // different from when you stop recording"); the meter keeps the level.
    mic.open(device, (l, peak) => { if (!live) return; setLevel(l); if (peak > 0) micGave.current = true; if (phaseRef.current === "rec") heard.current.push([lastT.current, peak]); },
      (s) => {
        void heardMic(s);
        // It went away during a take: what was said so far is the take. Without a microphone the status bar says that.
        if (!live || (phaseRef.current !== "count" && phaseRef.current !== "rec")) return;
        stopRef.current();
        if (s === "allowed" && document.hidden) setStoppedAway(true);
        else if (s === "allowed") setNote(t("record.mic_gone"));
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
    if (!line || !c) return;
    const clip = clips?.(line.id);
    let live = true, urls: Record<Part, string> | null = null;
    // Up to where a Preview ends, with the take moved as far as it goes.
    const read = clip ? fetch(clip.url).then((r) => r.arrayBuffer()) : clips ? null : projects.lineSounds?.(project.id, line.id, c.fromMs, c.stopMs + PREVIEW_TAIL_MS + MOVE_MS);
    read?.then((bytes) => {
      if (!live) return;
      urls = playable(bytes);
      if (urls) setSounds({ line: line.id, fromMs: clip ? line.startMs - clip.leadMs : c.fromMs, urls });
    }).catch(() => {});
    return () => { live = false; setSounds(null); if (urls) Object.values(urls).forEach((u) => URL.revokeObjectURL(u)); };
  }, [project.id, projects, clips, line?.id, line?.startMs, line?.endMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const apart = sounds?.line === picked ? sounds : null;
  const playsRef = useRef({ loudness, apart });
  playsRef.current = { loudness, apart };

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
  // Where the video was on the last frame, and since when; and whether the microphone gave any sound since Record.
  const held = useRef<{ t: number; page: number; since: number } | null>(null);
  const micGave = useRef(false);
  const seek = (ms: number) => { const v = player.current; if (v) v.currentTime = Math.max(0, (ms - base.current) / 1000); setNow(ms); };

  const halt = useCallback(() => {
    turn.current++;
    cancelAnimationFrame(frame.current);
    if (still.current) clearTimeout(still.current.timer);
    still.current = null;
    const v = player.current;
    v?.pause();
    lastLevel.current = null;
    takeEl.current?.pause();
    PARTS.forEach((part) => soundEls.current[part]?.pause());
    beep?.stop();
  }, [beep]);
  useEffect(() => () => { halt(); }, [halt]);

  const pick = (id: string) => {
    if (phaseRef.current !== "ready") stop();
    setPicked(id);
    placed.current = null;
    setNote("");
    setSilent(false);
    base.current = baseOf(id);
    const l = lines?.find((x) => x.id === id);
    if (l) seek(l.startMs);
  };
  // Stand at the first line once the lines are in. A layout effect, so it runs before the next click:
  // as a passive effect it could run after a quick pick and jump back to the first line (CI, 19 Dec).
  useLayoutEffect(() => { if (line && phaseRef.current === "ready") { base.current = baseOf(line.id); seek(line.startMs); } }, [lines]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || !lines) return;
    if (lines.some((l) => l.id === open)) pick(open);
    onOpened?.();
  }, [open, lines]); // eslint-disable-line react-hooks/exhaustive-deps

  const offsetOf = (id: string) => offsets.current[id] ?? all.find((t) => t.line === id)?.offsetMs ?? 0;

  /** Ends the take and saves it, up to `stoodMs` where the video stopped by itself. */
  function finishTake(stoodMs = Infinity) {
    const now = saving.current = saveTake(stoodMs);
    void now.then(() => { if (saving.current === now) saving.current = Promise.resolve(null); });
  }

  /** The line whose take it saved. */
  async function saveTake(stoodMs: number): Promise<string | null> {
    if (!line || !c) return null;
    go("saving");
    halt();
    const mine = turn.current;
    const began = recStart.current, said = lastT.current - began;
    const { waits } = clock.current, zero = clock.current.zero();
    let saved: string | null = null;
    try {
      const whole = await mic.stopTake();
      const known = whole.fromMs !== undefined;
      if (whole.samples.length < (whole.rate * SHORTEST_MS) / 1000 || (known && said < SHORTEST_MS)) {
        // After more than a moment it isn't a take called off, but a microphone that gave nothing.
        if (said > 1000) setNote(t("record.mic_silent"));
        if (turn.current !== mine) return null;
        go("ready");
        seek(line.startMs);
        return null;
      }
      const { rec, startMs } = known ? placeTake(whole, zero ?? recPage.current - began, line, Math.min(stoodMs, c.stopMs + AFTER_MS), zero === null ? [] : waits) : { rec: whole, startMs: began };
      // Only told: the take counts as any other (Jakub, 24 Dec: "do not detect silent takes. you can just give notification").
      const heardNothing = isSilent(rec.samples);
      const now = await takes.save(project.id, line.id, startMs, rec, normalizeNext);
      saved = line.id;
      latest.current = now.filter((t) => lines?.some((l) => l.id === t.line));
      delete offsets.current[line.id];
      setAll(now);
      // On another line already, it isn't about the one shown.
      setSilent(heardNothing && turn.current === mine);
    } catch (e) {
      setNote(t("record.save_failed", { reason: reason(e) }));
    }
    // Another line can be counting down by now.
    if (turn.current !== mine) return saved;
    if (saved && stoodMs !== Infinity) setNote(t("record.video_stopped"));
    go("ready");
    return saved;
  }
  lastTake.current = () => { if (phaseRef.current === "rec") finishTake(); return saving.current; };

  /** Plays the line's sounds at `t`, as loud as their sliders say; `during` is the part said over. They wait for a video
   *  that `stood`. A change takes LEVEL_FADE_MS of the video, so it doesn't click (Jakub, 21 Dec 01:15). */
  function mix(t: number, during: boolean, stood: boolean) {
    const v = player.current;
    if (!v) return;
    const { loudness, apart } = playsRef.current;
    const set = { video: loudness.video.at, background: loudness.background.at, voice: loudness.voice.at, others: loudness.others.at };
    const dubbed = during && (phaseRef.current !== "preview" || !!takeEl.current);
    const want = levels(!!apart, set, dubbed);
    const was = lastLevel.current;
    const now = was ? toward(was.levels, want, Math.min(1, Math.abs(t - was.at) / LEVEL_FADE_MS)) : want;
    lastLevel.current = { levels: now, at: t };
    for (const part of PARTS) {
      const a = soundEls.current[part];
      if (!a || !apart) continue;
      sound(a, now[part]);
      if (stood) a.pause(); else follow(a, t - apart.fromMs);
    }
    sound(v, now.video);
  }

  /** Whether the video is held where it is, `t`: an iPhone whose microphone another app uses never says so. A page that drew
   *  no frames meanwhile wasn't looking. */
  function stuckAt(t: number, page: number) {
    const was = held.current;
    held.current = { t, page, since: was && was.t === t && page - was.page < STUCK_MS / 2 ? was.since : page };
    return page - held.current.since >= STUCK_MS;
  }

  /** Ends a countdown or take that can't go on, says why, and lets the microphone go, so the next Record starts anew. */
  function giveUp() {
    void mic.hold(false);
    if (phaseRef.current === "rec") void mic.stopTake().catch(() => {});
    halt();
    // Record stays off as long as a phone takes no taps on a button that changed, so none is lost without a sign.
    go("saving");
    const mine = turn.current;
    setTimeout(() => { if (turn.current === mine && phaseRef.current === "saving") go("ready"); }, GAVE_UP_MS);
    if (line) seek(line.startMs);
    setNote(micGave.current ? t("common.cant_play") : t("record.mic_silent"));
  }

  function loop() {
    const v = player.current;
    if (!v || !c) return;
    if (still.current) {
      setNow(still.current.firstMs - Math.max(0, still.current.until - performance.now()));
      frame.current = requestAnimationFrame(loop);
      return;
    }
    const t = v.currentTime * 1000 + base.current, page = performance.now(), stood = stands(v);
    lastT.current = t;
    setNow(t);
    const p = phaseRef.current;
    clock.current.see(t, page);
    const stoodMs = clock.current.stoodAt(page);
    if ((p === "count" || (p === "rec" && stoodMs === null)) && stuckAt(t, page)) return giveUp();
    // Before the line it only plays on later.
    if (stoodMs !== null && p === "count") clock.current = new VideoClock();
    // The still first frame can end before the video is there: the take waits for it (DUB-178).
    if (p === "count" && t >= c.recordMs && v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      recStart.current = Math.round(t);
      heard.current = [];
      // A beep the sound was late for must not end up in the take.
      beep?.stop();
      recPage.current = page;
      mic.startRecording(page - LEAD_MS);
      go("rec");
    }
    mix(t, phaseRef.current === "rec" || (p === "preview" && t >= c.recordMs && t < c.stopMs), stood);
    if (p === "rec" && stoodMs !== null) return finishTake(stoodMs);
    if (phaseRef.current === "rec" && (t >= c.stopMs || v.ended)) return finishTake();
    if (p === "preview") {
      const other = tryRef.current;
      const at = other ? other.startMs + other.offsetMs : mine?.startMs != null ? mine.startMs + offsetOf(mine.line) : null;
      const a = takeEl.current;
      let untilMs = c.stopMs + PREVIEW_TAIL_MS;
      if (a && at != null) {
        sound(a, 1);
        // A take moved later is heard to its end, also after the video's (DUB-213).
        untilMs = Math.max(untilMs, at + (a.duration * 1000 || 0));
        if (stood && !v.ended) a.pause(); else if (!v.ended) follow(a, t - at);
      }
      if (t >= untilMs || (v.ended && (!a || a.paused))) { halt(); go("ready"); return; }
    }
    frame.current = requestAnimationFrame(loop);
  }

  function start(p: "count" | "preview", from = c?.fromMs ?? 0) {
    if (!c || !player.current) return;
    halt();
    setNote("");
    if (p === "count") setSilent(false);
    placed.current = null;
    seek(from);
    go(p);
    clock.current = new VideoClock();
    held.current = null;
    micGave.current = false;
    starts(player.current);
    const firstMs = Math.max(from, base.current);
    mix(firstMs, p === "preview" && firstMs >= c.recordMs && firstMs < c.stopMs, true);
    const missing = p === "count" ? PRE_ROLL_MS - (c.recordMs - firstMs) : 0;
    if (missing > 0) return standStill(firstMs, missing);
    play();
    frame.current = requestAnimationFrame(loop);
  }

  /** A video the browser doesn't let play calls it off, and the microphone goes: nothing would ever end it (DUB-216). */
  function play() {
    const mine = turn.current;
    // Paused before it began: not a failure.
    player.current?.play()?.catch((e: DOMException) => {
      if (e.name === "AbortError" || mine !== turn.current) return;
      if (taking()) giveUp(); else stop();
    });
  }

  /** Counts down `ms` on the first frame, then plays. A timer ends it: a hidden page draws no frames (DUB-92). */
  function standStill(firstMs: number, ms: number) {
    // Safari only plays later, from the timer, a video that a press has already played.
    player.current?.play().catch(() => {});
    player.current?.pause();
    PARTS.forEach((part) => soundEls.current[part]?.pause());
    const timer = setTimeout(() => {
      still.current = null;
      cancelAnimationFrame(frame.current);
      play();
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
    setTurningOn(true);
    void turning.then((s) => {
      setTurningOn(false);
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
      setSilent(false);
      setAll(t);
    } catch (e) {
      setNote(t("record.save_failed", { reason: reason(e) }));
    }
  }
  const recordOrRetake = () => { if (done) void retake(); else record(); };
  // Plays the line, with your take when there is one (DUB-26: also before recording).
  const preview = () => {
    if (!line || !canPlay || phaseRef.current !== "ready") return;
    start("preview", placed.current ?? undefined);
  };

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
      setSilent(false);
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
    if (phaseRef.current === "ready") placed.current = ms;
    seek(ms);
  };

  function stop() {
    // Stop while recording ends the take and keeps it (DUB-26).
    if (phaseRef.current === "rec") return finishTake();
    if (phaseRef.current === "count") void mic.hold(false);
    halt();
    go("ready");
    placed.current = null;
    if (line) seek(line.startMs);
  }

  const stopRef = useRef(stop);
  stopRef.current = stop;

  const taking = () => phaseRef.current === "count" || phaseRef.current === "rec";
  useEffect(() => {
    if (!going) return;
    going.current = { on: () => taking() || phaseRef.current === "saving", stop: () => { if (taking()) stopRef.current(); } };
    return () => { going.current = null; };
  }, [going]);
  // A hidden page draws no frames: the video's own clock moves the take on, so it ends on time (DUB-92).
  const onClock = () => { if (taking()) { cancelAnimationFrame(frame.current); loop(); } };
  // Stopped from outside (a browser in the background, a media key): the take ends here.
  const onPaused = () => {
    if (!taking() || still.current || !player.current?.paused) return;
    const away = document.hidden;
    // An iPhone also pauses it as it gives the microphone to another app.
    if (phaseRef.current === "count" && !micGave.current && !away) return giveUp();
    stop();
    if (away) { setNote(""); setStoppedAway(true); }
  };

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
  // They rest only while something is typed, in an open list or menu, and behind a question (DUB-123); not beside the
  // sliders of What you hear, to hear a change right away.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  // Tab brought the focus where it is, so a control there keeps its own Space and Enter; after a click they are Record's.
  const tabbed = useRef(false);
  keys.current = (e) => {
    if (e.key === "Tab") tabbed.current = true;
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    if (document.querySelector("[aria-modal=true]")) return;
    const on = e.target instanceof HTMLElement ? e.target : null;
    if (on?.closest("[role=listbox], [role=menu], [role=dialog]:not([data-hear])")) return;
    // A slider or a bar between two areas moves with these.
    if (/^(Arrow|Home$|End$|Page)/.test(e.key) && on?.closest("input[type=range], [role=separator]")) return;
    const own = tabbed.current && !!on && ((e.key === " " && on.matches("input")) || ((e.key === " " || e.key === "Enter") && on.matches("button, a") && !on.matches("[aria-current=step]")));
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
  const playersTaking = host?.taking ?? [];
  const waitsFor = host?.waiting ?? "";
  const asksEarly = missing > 0 || playersTaking.length > 0;
  const escAsks = hasEarly && all.length > 0 && asksEarly && !waitsFor;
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
  useEffect(() => { onTaking?.(busy); }, [busy, onTaking]);
  useEffect(() => () => onTaking?.(false), [onTaking]);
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
    preview();
  };
  const waveOf = async (t: PreviousTake) => { const w = await takes.waveform!(project.id, picked!, t.number); return () => soundOf(t, w); };
  const chooseMic = (id: string) => { setNote(""); pickMic.choose(id || null, micState === "allowed"); };
  const tryMic = () => { setMicState(null); setOpened((n) => n + 1); };
  const micNow: MicNow = { state: turningOn ? "asking" : micState ?? "asking", browser: mic.browser, away: micState === "allowed" ? pickMic.away : null, retry: tryMic };

  // A line whose voices aren't split has one sound.
  const hear: { name: string; level: Level }[] = apart
    ? [
        { name: t("record.background"), level: loudness.background },
        { name: t("record.voice_of", { name: who?.name ?? "" }), level: loudness.voice },
        { name: t("record.other_voices"), level: loudness.others },
      ]
    : [{ name: t("record.original_sound"), level: loudness.video }];

  return {
    project, party, hasEarly, onDone, lines, chars, all, only, filter, shown, picked, pick, line, who, tint,
    phase, busy, now, count, src, cantPlay, canPlay, c, span, at, head,
    mine, done, hasTake, canGoOn, finishing, canFinish, untaken, missing, escAsks, askEarly: askEarly && !waitsFor, setAskEarly, finishEarly, asksEarly, waitsFor, playersTaking,
    original, hear, take, takeFrom, offset, normalizeOn, current, playing: inPreview,
    media: { player, takeEl, soundEls, takeUrl: trying?.url ?? takeUrl, sounds: apart?.urls ?? null, onClock, onPaused,
      // Ends what was going on; what was said so far stays the take.
      onError: () => { if (phaseRef.current !== "ready" && phaseRef.current !== "saving") stop(); setBroken(src); },
      // A new clip loads from its start; stand at the line again.
      onLoadedMetadata: () => { if (clips && line && phaseRef.current === "ready") seek(line.startMs); } },
    jump, stop, preview, previewTake, useTake, waveOf, recordOrRetake, canRecord, later, keepAndGo, finish: () => finish(onDone), move, normalize,
    micState, level, device, devices, chooseMic, note, stoppedAway, micNow, link, silent,
  };
}
