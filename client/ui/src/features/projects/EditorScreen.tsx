import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useSaver, type Saver } from "../../components/saver";
import { useNote } from "../../components/useNote";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog, DialogProgress } from "../../components/Dialog";
import { Empty } from "../../components/Empty";
import { FieldButton, SearchField } from "../../components/Field";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { TickAll } from "../../components/Tick";
import { AskVoices } from "../../components/AskVoices";
import { MakingVoices } from "../../components/MakingVoices";
import { useVoicing } from "../../components/useVoicing";
import { ModelsNeeded } from "../speech/ModelsNeeded";
import { cantPlay as cantPlayText } from "../../components/VideoPlayer";
import { useVolume } from "../../components/useVolume";
import { VolumeControl } from "../../components/VolumeControl";
import { Icon } from "../../components/Icon";
import { Menu, type MenuItem } from "../../components/Menu";
import { afterCuts, effectiveCuts, joined, partsWithout, shifted } from "../editor/cuts";
import type { Character, ClipboardPort, Line, OriginalVoice, Project, ProjectsPort, Script, SoundPort, SpeechPort } from "../../ports";
import { andList } from "../../components/andList";
import { createPlayhead, usePlayhead, type Playhead } from "../../components/playhead";
import { isCovered, isTyping, modKey, redoKey, shortcut } from "../../components/keys";
import { Splitter } from "../editor/Splitter";
import { mergeItem, moveToItem, Timeline, withTicked } from "../editor/Timeline";
import {
  addCharacter, addLine, asTyped, changedLine, clock, isSaved, mergeCharacters, mergeLines, nextOfCharacter, removeLines, parseClock, CHARACTERS_MAX, removeCharacter, removeLine, renameCharacter, sameScript, setColour, setIn, setOut,
  splitLine, updateLine, copyLines, duplicateLines, pasteLines, type CopiedLine,
} from "../editor/script";

/** Lines copied with Ctrl+C or Ctrl+X, kept while the app runs so they paste in another project too (DUB-53). */
let copied: CopiedLine[] = [];

/** The most letters a line can have; the core refuses more when saving. */
const TEXT_MAX = 500;
import { length } from "./format";
import { Select } from "../../components/Select";
import { CharTag, RoleTag } from "../../components/CharTag";
import { t, tWith, tAround, reason, reasonAlone } from "../../language";
import { store, stored } from "../../components/stored";

const EMPTY: Script = { characters: [], lines: [] };
/** Whether the search finds a line: by its words, or by the character the list shows for it, Unassigned too (B26). */
const finds = (characters: Character[], search: string) => {
  const q = search.trim().toLowerCase();
  const names = new Map<string | null, string>(characters.map((c) => [c.id, c.name.toLowerCase()]));
  const nobody = t("common.unassigned").toLowerCase();
  return (l: Line) => !q || l.text.toLowerCase().includes(q) || (names.get(l.character) ?? nobody).includes(q);
};

/** Sizes of the editor's areas, kept between visits. */
const SIZES = "letsdubit.editor.sizes";
type Sizes = { w: number; ch: number; tl: number; vid: number };
/** The video pane is never narrower than its controls need (462 px measured, 16 Dec: some went missing at 400). */
const SIDE_MIN = 480;
const LIMITS = { w: [320, 900], ch: [96, 600], tl: [140, 560], vid: [120, 900] } as const;
/** The selected line's form always keeps this much under the video (DUB-63): all of its fields (242 px measured, finding 92). */
const FORM_MIN = 242;
/** In a window too low for both, the video with its bar keeps this much and the form scrolls. */
const STAGE_MIN = 120;
/** The bar with Save at the bottom (.footer). */
const FOOTER = 60;
function loadSizes(): Sizes {
  // The characters table shows three rows (B32).
  const d = { w: 560, ch: 184, tl: 240, vid: 300 };
  try { return { ...d, ...JSON.parse(stored(SIZES) ?? "{}") }; } catch { return d; }
}

/**
 * The line editor (canvas: Line editor): characters, lines, the video, the
 * selected line and the timeline. Edits are a draft until Save.
 */
const CHAR_COLS = "18px 28px 48px minmax(0, 1fr)";

export function EditorScreen({ project, projects, clipboard, sound, speech, onDirty, saver, onBack }: {
  project: Project; projects: ProjectsPort; clipboard?: ClipboardPort; sound?: SoundPort;
  /** Asks for any missing model before the project can be edited (DUB-67). */
  speech?: SpeechPort; onDirty: (dirty: boolean) => void; saver?: Saver;
  /** Back to Projects, when its lines can't be opened (DUB-219). */
  onBack?: () => void;
}) {
  const [status, setStatus] = useNote();
  // The project's row as it changes (a cut makes a new video while the editor stays open).
  const [live, setLive] = useState(project);
  const heard = useRef(0);
  useEffect(() => projects.subscribe((p) => { if (p.id === project.id) { heard.current++; setLive(p); } }), [projects, project.id]);
  const lengthMs = live.lengthMs ?? 0;
  /** Counts loads of the video and script, so they load again after a cut. */
  const [loads, setLoads] = useState(0);
  const goneRef = useRef<[number, number][]>([]);
  const [playhead] = useState(createPlayhead);
  const [video, setVideo] = useState<string | null>(null);
  const [videoError, setVideoError] = useState("");
  /** The address that couldn't be played (DUB-178): a cut's new video has another. */
  const [broken, setBroken] = useState<string | null>(null);
  const cantPlay = video !== null && broken === video;
  const [wave, setWave] = useState<Uint8Array | null>(null);
  // Each line's own voice (DUB-57), and the characters soloed: only theirs are heard (several at once, 20 Dec 21:13).
  const [voices, setVoices] = useState<OriginalVoice[]>([]);
  const [solo, setSolo] = useState<string[]>([]);
  // The voices are made again only when asked for (DUB-102): with the button, or the question when it's opened.
  const [stale, setStale] = useState(false);
  const [askVoices, setAskVoices] = useState(false);
  const [voicing, regenerate] = useVoicing(projects, project.id);
  // Not asked while they're made already, nor before that's known.
  const needsVoices = stale && voicing === null;
  const making = !!voicing;
  useEffect(() => { if (making) setAskVoices(false); }, [making]);
  const makingNow = useRef(making);
  makingNow.current = making;
  const checkVoices = useCallback(async () => {
    const needs = await (projects.needsVoices?.(project.id) ?? false);
    setStale(needs);
    return needs;
  }, [projects, project.id]);
  /** Counts the video's seeks, so soloed characters play from the new place. */
  const [seeks, setSeeks] = useState(0);
  const [saved, setSaved] = useState<Script | null>(null);
  const [script, setScript] = useState<Script>(EMPTY);
  const [selLine, setSelLine] = useState<string | null>(null);
  // Lines ticked for Merge or Remove together (Ctrl+click, Shift+click or the boxes).
  const [tickedAll, setTicked] = useState<string[]>([]);
  const [menu, setMenu] = useState<{ x: number; y: number; label: string; items: MenuItem[] } | null>(null);
  // Parts marked on the timeline to cut out (playback time). The preview skips them; Save makes
  // the video without them (after asking, as the lines in them go for good).
  const [cuts, setCuts] = useState<[number, number][]>([]);
  const cutsRef = useRef(cuts);
  cutsRef.current = cuts;
  const [askCut, setAskCut] = useState(false);
  const [recutting, setRecutting] = useState(false);
  /** Someone waits to leave once it's saved: with a cut, once the new video is made (finding 94). */
  const waiting = useRef<((saved: boolean) => void) | null>(null);
  const settle = useCallback((saved: boolean) => { waiting.current?.(saved); waiting.current = null; }, []);
  useEffect(() => () => settle(false), [settle]);
  // Also a cut started before this editor opened: its lines are the old ones until that's done (DUB-124).
  useEffect(() => { if (live.state === "copying") setRecutting(true); }, [live.state]);
  /** What the running cut takes out, in the old video's time. */
  const cutting = useRef<[number, number][]>([]);
  /** The new video is loading: it starts at 0, the playhead waits for it where it is. */
  const reloading = useRef(false);
  const recut = async (parts: [number, number][]) => {
    cutting.current = goneRef.current;
    const before = heard.current;
    const p = await projects.recut(project.id, parts);
    // The cut may already have finished (or failed) before this answer came.
    if (heard.current === before) setLive(p);
    setRecutting(true);
  };
  useEffect(() => {
    if (!recutting || live.state === "copying") return;
    setRecutting(false);
    // A failed cut sends the old row back, still ready, with the reason: the marks stay to try again.
    if (live.state === "ready" && !live.error) {
      // The playhead stays at the same moment, and the new video goes there (finding 165).
      reloading.current = true;
      playhead.move(Math.min(lengthMs, shifted(playhead.ms, cutting.current)));
      setCuts([]); setLoads((n) => n + 1); setStatus(t("editor.saved_cut"));
      settle(true);
    } else {
      setError(live.error ? t("editor.cut_failed_why", { reason: reason(live.error) }) : t("editor.cut_failed"));
      settle(false);
    }
  }, [recutting, live.state, live.error, lengthMs, playhead, setStatus, settle]);
  // Characters ticked for Merge or Remove together, like lines.
  const [tickedCharsAll, setTickedChars] = useState<string[]>([]);
  const [askingMany, setAskingMany] = useState<string[] | null>(null);
  const [askLines, setAskLines] = useState(false);
  /** A line and the next one, another character's, to merge. */
  const [askMerge, setAskMerge] = useState<[Line, Line] | null>(null);
  const [selChar, setSelChar] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const level = useVolume();
  const { volume, muted } = level;
  const [error, setError] = useState("");
  /** Why the lines couldn't be opened: nothing could be saved then. */
  const [unopened, setUnopened] = useState("");
  const [saving, setSaving] = useState(false);
  /** Counts presses of Ctrl+S. */
  const [saveKey, setSaveKey] = useState(0);
  const [sizes, setSizes] = useState<Sizes>(loadSizes);
  const player = useRef<HTMLVideoElement>(null);
  /** Play line: the line it stops at the end of, wherever that is by then (B44). */
  const only = useRef<string | null>(null);
  /** Loop: the picked line, read while playing. */
  const looping = useRef<Line | null>(null);

  const dirty = saved !== null && !isSaved(script, saved);
  /** The field a time or a name is being typed in: it isn't in the script yet, but it isn't saved either (B16, B17). */
  const [typed, setTyped] = useState<string | null>(null);
  const onTyped = useCallback((field: string, on: boolean) => setTyped((now) => (on ? field : now === field ? null : now)), []);
  const size = (k: keyof Sizes) => (v: number) => setSizes((s) => { const n = { ...s, [k]: v }; store(SIZES, JSON.stringify(n)); return n; });

  useEffect(() => {
    let live = true;
    projects.videoUrl(project.id).then((u) => live && setVideo(u), (e) => live && setVideoError(t("editor.video_failed", { reason: reason(e) })));
    projects.script(project.id).then((s) => { if (live) { setSaved(s); setScript(s); past.current = []; future.current = []; } }, (e) => live && setUnopened(String(e instanceof Error ? e.message : e).startsWith("@damaged") ? t("editor.lines_damaged") : reasonAlone(e)));
    projects.waveform(project.id).then((w) => live && setWave(w), () => undefined);
    projects.originals?.(project.id).then((v) => live && setVoices(v), () => undefined);
    // Asks only when it's opened, not after a Save or a cut, nor when leaving (Jakub, 24 Dec: "it should only pop up when
    // you open the project").
    checkVoices().then((needs) => { if (live && needs && loads === 0 && !makingNow.current) setAskVoices(true); }, () => undefined);
    return () => { live = false; };
  }, [projects, project.id, loads, checkVoices]);
  // The takes were made again: show and play the new ones (DUB-57).
  useEffect(() => projects.onOriginals?.(project.id, () => {
    projects.originals?.(project.id).then(setVoices, () => undefined);
    checkVoices().catch(() => undefined);
  }), [projects, project.id, checkVoices]);
  const makeVoices = () => {
    setAskVoices(false);
    setError("");
    player.current?.pause();
    // Whatever came of it, the mark says what's true now.
    regenerate().catch((e) => setError(t("editor.voices_failed", { reason: reason(e) }))).then(checkVoices).catch(() => undefined);
  };
  // While the new video is made, the changes are already saved: leaving loses nothing (B7).
  useEffect(() => { onDirty((dirty || cuts.length > 0 || !!typed) && !recutting && !saving); }, [dirty, cuts.length, typed, recutting, saving, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  useEffect(() => { if (player.current) { player.current.volume = volume; player.current.muted = muted || solo.length > 0; } }, [volume, muted, video, solo.length]);
  // Soloed characters: only their original takes play, from wherever the video is (DUB-57). A take counts as the
  // character its line has now, so merged or moved lines are heard with their new character before Save.
  useEffect(() => {
    if (!sound) return;
    const v = player.current;
    if (solo.length === 0 || !playing || !v) return sound.stop();
    const now = new Map(script.lines.map((l) => [l.id, l.character ?? ""]));
    const clips = voices.filter((x) => solo.includes(now.get(x.line) ?? x.character)).map((x) => ({ url: x.url, fromMs: x.fromMs }));
    sound.play(clips, v.currentTime * 1000, muted ? 0 : volume);
  }, [sound, solo, playing, volume, muted, voices, seeks, script.lines]);
  useEffect(() => () => sound?.stop(), [sound]);
  // A removed or merged character isn't heard any more.
  useEffect(() => { if (solo.some((id) => !script.characters.some((c) => c.id === id))) setSolo((s) => s.filter((id) => script.characters.some((c) => c.id === id))); }, [solo, script.characters]);
  const toggleSolo = (c: Character) => {
    const next = solo.includes(c.id) ? solo.filter((id) => id !== c.id) : [...solo, c.id];
    setSolo(next);
    const names = script.characters.filter((x) => next.includes(x.id)).map((x) => x.name);
    setStatus(names.length ? t("editor.hearing", { names: andList(names) }) : t("editor.hearing_all"));
  };

  const lines = script.lines;
  /** Characters that have a line; the others are marked in their list (DUB-103). */
  const speaking = useMemo(() => new Set(lines.map((l) => l.character)), [lines]);
  const line = lines.find((l) => l.id === selLine) ?? null;
  const at = line ? lines.indexOf(line) : -1;
  looping.current = loop ? line : null;

  // The playhead follows the video smoothly while it plays; a line plays to its Out, or loops.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const v = player.current;
      if (v) {
        const ms = v.currentTime * 1000;
        const l = looping.current;
        const one = only.current ? current.current.lines.find((x) => x.id === only.current) : undefined;
        if (l) {
          // Loop: keep going round the picked line, wherever the playhead is put.
          if (ms >= l.endMs || ms < l.startMs - 50) v.currentTime = l.startMs / 1000;
        } else {
          // Parts marked to cut out are skipped, as the video will be once saved.
          // What saving really takes out, short leftover bits too (B4).
          const cut = goneRef.current.find(([a, b]) => ms >= a && ms < b - 20);
          if (cut) {
            if (cut[1] >= v.duration * 1000 - 50) { v.pause(); v.currentTime = cut[0] / 1000; } else v.currentTime = cut[1] / 1000;
          } else if (one && ms >= one.endMs) { v.pause(); only.current = null; }
        }
        playhead.move(v.currentTime * 1000);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, playhead]);

  const seek = useCallback((ms: number) => {
    const t = Math.max(0, Math.min(lengthMs, ms));
    playhead.jump(t);
    only.current = null;
    if (player.current) player.current.currentTime = t / 1000;
  }, [lengthMs, playhead]);
  const togglePlay = useCallback(() => {
    const v = player.current;
    if (!v) return;
    if (v.paused) void v.play()?.catch?.(() => undefined);
    else v.pause();
  }, []);
  const playLine = (l: Line | null = line) => {
    const v = player.current;
    if (!l || !v) return;
    seek(l.startMs);
    only.current = l.id;
    void v.play()?.catch?.(() => undefined);
  };

  const who = (id: string | null) => script.characters.find((c) => c.id === id) ?? null;
  const shown = useMemo(() => {
    const found = finds(script.characters, search);
    return lines.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => found(l));
  }, [lines, search, script.characters]);
  const hides = useMemo(() => { const ids = new Set(shown.map(({ l }) => l.id)); return (l: Line) => !ids.has(l.id); }, [shown]);
  const unassigned = lines.filter((l) => !l.character).length;
  const full = script.characters.length >= CHARACTERS_MAX;
  // Only ticks you can see count: not lines the search hides (B11) or that Ctrl+Z took away (B15),
  // nor characters merged or removed since (B20).
  const ticked = useMemo(() => { const ids = new Set(shown.map(({ l }) => l.id)); return tickedAll.filter((id) => ids.has(id)); }, [tickedAll, shown]);
  const tickedChars = useMemo(() => tickedCharsAll.filter((id) => script.characters.some((c) => c.id === id)), [tickedCharsAll, script.characters]);
  // One ticked line is the one Merge and Remove act on (B13).
  const one = ticked.length === 1 ? lines.find((l) => l.id === ticked[0]) ?? null : null;
  // Else the picked one, unless the search hides it (B10, B24).
  const target = one ?? (line && shown.some(({ l }) => l.id === line.id) ? line : null);

  // Undo (Ctrl+Z) and redo (Ctrl+Y, Ctrl+Shift+Z). Changes with the same `key` in a row are one
  // step: a whole drag, or typing in one line's text (until a pause of 1.5 s).
  const current = useRef(script);
  current.current = script;
  // A step holds the lines and the parts marked to cut, so Ctrl+Z undoes a cut too.
  type Step = { s: Script; c: [number, number][] };
  const past = useRef<Step[]>([]);
  const future = useRef<Step[]>([]);
  const last = useRef({ key: "", at: 0 });
  const record = (prev: Step, key = "") => {
    const now = Date.now();
    const same = key !== "" && key === last.current.key && (key.startsWith("drag") || now - last.current.at < 1500);
    if (!same) { past.current.push(prev); if (past.current.length > 200) past.current.shift(); }
    future.current = [];
    last.current = { key, at: now };
  };
  const now = (): Step => ({ s: current.current, c: cutsRef.current });
  const sameStep = (a: Step, b: Step) => sameScript(a.s, b.s) && a.c.length === b.c.length && a.c.every(([from, to], i) => from === b.c[i][0] && to === b.c[i][1]);
  const go = (to: Step) => { current.current = to.s; setScript(to.s); cutsRef.current = to.c; setCuts(to.c); setError(""); };
  /** One change; one that changes nothing is no step to undo, and keeps what can be redone (B36). */
  const take = (to: Step, key?: string) => { if (!sameStep(now(), to)) record(now(), key); go(to); };
  const edit = (s: Script, key?: string) => { take({ s, c: cutsRef.current }, key); setStatus(""); };
  /** Marks or un-marks parts to cut, as a step Ctrl+Z can undo. */
  const markCuts = (c: [number, number][]) => take({ s: current.current, c });
  const change = (f: (s: Script) => Script, key?: string) => edit(f(current.current), key);
  const undo = (back: boolean) => {
    const [from, to] = back ? [past.current, future.current] : [future.current, past.current];
    // A step can end where it began: a line dragged there and back, a letter typed and deleted (B36).
    const was = now();
    let st = from.pop();
    while (st && sameStep(st, was)) st = from.pop();
    if (!st) return setStatus(back ? t("editor.no_undo") : t("editor.no_redo"));
    to.push(was);
    last.current = { key: "", at: 0 };
    go(st);
    setStatus(back ? t("editor.undone", { key: redoKey() }) : t("editor.redone"));
    // The line it changed is picked and in view; the playhead moves only when it isn't on it (B37).
    const l = changedLine(was.s, st.s);
    if (!l) return;
    reveal([l], st.s);
    pick(l, l.id === selLine || (l.startMs <= playhead.ms && playhead.ms < l.endMs));
    return l;
  };
  // What Delete acts on: what was picked last, a line or a character (DUB-53, B12).
  const area = useRef<"lines" | "chars">("lines");
  const pick = (l: Line, stay = false) => { area.current = "lines"; setSelLine(l.id); if (l.character) setSelChar(l.character); if (!stay) seek(l.startMs); };
  const pickChar = (id: string) => { area.current = "chars"; setSelChar(id); };
  const renameChar = (id: string) => { pickChar(id); setRenaming(id); };
  /** Lines just made or changed: a search that hides them ends, so they can be seen (B25). */
  const reveal = (ls: Line[], s: Script) => {
    const found = finds(s.characters, search);
    if (!ls.every(found)) setSearch("");
    setReveals((n) => n + 1);
  };
  /** Counts them, to scroll to one that was picked already. */
  const [reveals, setReveals] = useState(0);
  /** The field that gets the cursor once its line is picked, so typing doesn't run shortcuts (finding 89, B14). */
  const typeIn = useRef<{ line: string; field: string } | null>(null);
  // The picked line's row stays in view (DUB-18: ↓ went past the bottom of the list).
  useEffect(() => {
    const el = selLine ? document.querySelector<HTMLElement>(`.ed-lines [data-line="${selLine.replace(/["\\]/g, "\\$&")}"]`) : null;
    el?.scrollIntoView?.({ block: "nearest" });
    // Focus follows the picked line while it's in the list (B19).
    if (el && document.activeElement?.closest(".ed-lines [data-line]")) el.focus({ preventScroll: true });
    if (selLine && typeIn.current?.line === selLine) document.getElementById(typeIn.current.field)?.focus();
    typeIn.current = null;
  }, [selLine, reveals]);
  const tick = (l: Line) => setTicked((t) => {
    // The selected line joins the first tick, so Ctrl+click on a second line ticks both.
    // Not one the search hides (B43).
    const base = t.length === 0 && line && line !== l && shown.some((x) => x.l === line) ? [line.id] : t;
    return base.includes(l.id) ? base.filter((x) => x !== l.id) : [...base, l.id];
  });
  // A checkbox ticks only its own line (B14).
  const toggle = (l: Line) => { area.current = "lines"; setTicked((t) => (t.includes(l.id) ? t.filter((x) => x !== l.id) : [...t, l.id])); };
  const tickTo = (l: Line) => {
    // Only the lines the search shows (B12).
    const ls = shown.map(({ l: x }) => x), a = ls.findIndex((x) => x.id === selLine), b = ls.indexOf(l);
    if (a < 0) return tick(l);
    setTicked(ls.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id));
  };
  const charMenu = (x: number, y: number, c: Character) => setMenu({
    x, y, label: t("common.actions_for", { name: c.name }), items: [
      { label: t("common.rename"), icon: "rename", onSelect: () => renameChar(c.id) },
      { label: t("editor.change_colour"), icon: "colour", onSelect: () => pickColour(c) },
      ...mergeItem(script, c, tickedChars.length, mergeTickedChars, mergeChar),
      { label: t("common.remove"), icon: "trash", danger: true, onSelect: () => onRemoveCharacter(c.id) },
    ],
  });
  const mergeChar = (from: Character, into: Character) => {
    edit(mergeCharacters(script, from.id, into.id));
    pickChar(into.id);
    setStatus(t("editor.merged_character", { from: from.name, into: into.name }));
  };
  const tickChar = (c: Character) => setTickedChars((t) => {
    const base = t.length === 0 && selChar && selChar !== c.id ? [selChar] : t;
    return base.includes(c.id) ? base.filter((x) => x !== c.id) : [...base, c.id];
  });
  const toggleChar = (c: Character) => { area.current = "chars"; setTickedChars((t) => (t.includes(c.id) ? t.filter((x) => x !== c.id) : [...t, c.id])); };
  const tickCharsTo = (c: Character) => {
    const all = script.characters, a = all.findIndex((x) => x.id === selChar), b = all.indexOf(c);
    if (a < 0) return tickChar(c);
    setTickedChars(all.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id));
  };
  const mergeTickedChars = () => {
    const into = selChar && tickedChars.includes(selChar) ? selChar : tickedChars[0];
    const target = who(into);
    if (!target || tickedChars.length < 2) return;
    edit(tickedChars.filter((x) => x !== into).reduce((s, id) => mergeCharacters(s, id, into), script));
    pickChar(into);
    setTickedChars([]);
    setStatus(t("editor.merged_characters", { n: tickedChars.length, into: target.name }));
  };
  const removeTickedChars = (ids: string[]) => {
    edit(ids.reduce((s, id) => removeCharacter(s, id), script));
    setSelChar(null);
    setTickedChars([]);
    setAskingMany(null);
  };
  // ↑/↓ go through the lines the search shows (B12).
  const step = (d: number) => {
    const ls = shown.map(({ l }) => l), i = ls.findIndex((l) => l.id === selLine);
    const l = i < 0 ? ls[d > 0 ? 0 : ls.length - 1] : ls[i + d];
    if (l) pick(l);
  };

  const onAddCharacter = () => {
    const [s, c] = addCharacter(script);
    edit(s);
    renameChar(c.id);
  };
  // Move to (DUB-29): to someone else, or to a new character named straight away.
  const moveTo = (ls: Line[], to: Character | null) => {
    const [s, c] = to ? [script, to] : addCharacter(script);
    edit(ls.reduce((x, l) => updateLine(x, l.id, { character: c.id }), s));
    setSelChar(c.id);
    if (!to) renameChar(c.id);
  };
  const onRemoveCharacter = (id: string) => {
    if (script.lines.some((l) => l.character === id)) setAsking(id);
    else { edit(removeCharacter(script, id)); setSelChar(null); }
  };
  // The Remove button under Characters, and Delete after clicking a character.
  const removeChars = () => {
    if (tickedChars.length >= 2) {
      if (script.lines.some((l) => l.character && tickedChars.includes(l.character))) setAskingMany(tickedChars);
      else removeTickedChars(tickedChars);
    } else if (char) onRemoveCharacter(char.id);
  };
  const addAt = (character: string | null, ms: number) => {
    const made = addLine(script, ms, lengthMs, character);
    if (!made) return;
    edit(made[0]);
    area.current = "lines";
    typeIn.current = { line: made[1].id, field: "ln-text" };
    reveal([made[1]], made[0]);
    setSelLine(made[1].id);
    seek(made[1].startMs);
  };
  // For the character picked last: its own, or the one the picked line has now (B27).
  const addHere = () => addAt(area.current === "lines" && line ? line.character : selChar ?? line?.character ?? null, playhead.ms);
  const split = (l: Line) => {
    const made = splitLine(script, l.id, playhead.ms);
    if (made) { edit(made[0]); area.current = "lines"; reveal([made[1]], made[0]); setSelLine(made[1].id); }
  };
  // A merge that makes a line too long to save is refused, saying why (B16).
  const tooLong = (s: Script, id: string) => {
    const n = s.lines.find((x) => x.id === id)?.text.length ?? 0;
    if (n <= TEXT_MAX) return false;
    setError(t("editor.merged_long", { n, max: TEXT_MAX }));
    return true;
  };
  const mergeTicked = () => {
    // Into the selected line when it's ticked, else the one ticked first.
    const into = selLine && ticked.includes(selLine) ? selLine : ticked[0];
    const s = mergeLines(script, ticked, into);
    if (s && tooLong(s, into)) return;
    if (s) { edit(s); setSelLine(into); setTicked([]); setStatus(t("editor.merged_lines", { n: ticked.length, line: s.lines.findIndex((x) => x.id === into) + 1 })); }
  };
  /** The next row: the next line the search shows (B24). */
  const nextRow = (l: Line | null): Line | undefined => { const i = shown.findIndex((x) => x.l.id === l?.id); return i < 0 ? undefined : shown[i + 1]?.l; };
  // Just this line and the next, whatever is ticked (right-click menus, Jakub 17 Dec 14:57).
  // Asks first when the next one is another character's: it would become this one's (finding 90).
  const mergeWithNextLine = (l: Line | null, sure = false) => {
    setAskMerge(null);
    const next = nextRow(l);
    const s = l && next && mergeLines(script, [l.id, next.id], l.id);
    if (!s || tooLong(s, l.id)) return;
    if (l.character && next.character && l.character !== next.character && !sure) return setAskMerge([l, next]);
    edit(s);
    setSelLine(l.id);
    setTicked((t) => t.filter((x) => s.lines.some((y) => y.id === x)));
  };
  // On the timeline the next one is the next on its track (Jakub, 26 Dec: "on timeline it should merge with character's
  // next line, in table with the next row").
  const mergeOnTrack = (l: Line) => {
    const next = nextOfCharacter(script, l);
    const s = next && mergeLines(script, [l.id, next.id], l.id);
    if (!s || tooLong(s, l.id)) return;
    edit(s);
    setSelLine(l.id);
    setTicked((t) => t.filter((x) => x !== next.id));
  };
  const mergeNext = () => (ticked.length >= 2 ? mergeTicked() : mergeWithNextLine(target));
  /** After `gone` are removed: the picked line stays, else the next one the search shows is picked, and the video goes to it (B10, B38). */
  const pickAfter = (gone: string[], from: Line | null, stay: boolean) => {
    const left = shown.filter(({ l }) => !gone.includes(l.id)), at = from ? lines.indexOf(from) + 1 : 0;
    const next = (left.find(({ n }) => n >= at) ?? left[left.length - 1])?.l;
    if (!next) setSelLine(null);
    else if (next.id !== selLine) pick(next, stay);
  };
  const removeOne = (l: Line, stay = false) => {
    edit(removeLine(script, l.id));
    pickAfter([l.id], l, stay);
  };
  // More than one line asks first (Jakub, 17 Dec 12:43).
  const remove = (stay = false) => {
    if (ticked.length >= 2) setAskLines(true);
    else if (target) removeOne(target, stay);
  };
  const removeTicked = (stay = false) => {
    setAskLines(false);
    if (ticked.length < 2) return;
    edit(removeLines(script, ticked));
    pickAfter(ticked, line ?? lines.find((l) => ticked.includes(l.id)) ?? null, stay);
    setStatus(t("editor.removed_lines", { n: ticked.length }));
    setTicked([]);
  };
  // Copy, cut and paste (DUB-53): the ticked lines, else the selected one.
  const chosen = () => (ticked.length ? ticked : target ? [target.id] : []);
  const copy = () => {
    const ids = chosen();
    if (!ids.length) return false;
    copied = copyLines(script, ids);
    // As text too, for pasting somewhere else.
    void clipboard?.write(copied.map((l) => `${clock(l.startMs)}–${clock(l.endMs)} ${l.character || t("common.unassigned")}: ${l.text}`).join("\n")).catch(() => undefined);
    setStatus(t("editor.copied", { n: ids.length }));
    return true;
  };
  const cut = () => {
    const n = chosen().length;
    if (!copy()) return;
    // The playhead stays, so Ctrl+V puts them back where they were.
    if (ticked.length >= 2) removeTicked(true); else remove(true);
    setTicked([]);
    setStatus(t("editor.cut", { n }));
  };
  /** Lines just made: they become the selected ones. */
  const added = ([s, ls]: [Script, Line[]], did: "pasted" | "duplicated") => {
    edit(s);
    area.current = "lines";
    reveal(ls, s);
    setSelLine(ls[0].id);
    setTicked(ls.length > 1 ? ls.map((l) => l.id) : []);
    setStatus(t(`editor.${did}`, { n: ls.length }));
  };
  const paste = () => {
    const made = pasteLines(script, copied, playhead.ms, lengthMs);
    if (!made) return setStatus(copied.length ? "" : t("editor.no_paste"));
    added(made, "pasted");
  };
  const duplicate = (ids: string[]) => {
    const made = duplicateLines(script, ids, lengthMs);
    if (made) added(made, "duplicated");
  };
  // The part picked on the timeline ticks its lines, only those the search shows (DUB-88).
  const pickLines = (ids: string[]) => {
    const seen = ids.filter((id) => shown.some(({ l }) => l.id === id));
    if (seen.length) area.current = "lines";
    setTicked((t) => (t.length === seen.length && t.every((id, i) => id === seen[i]) ? t : seen));
  };
  const pickColour = (c: Character) => {
    pickChar(c.id);
    const input = document.getElementById(`colour-${c.id}`) as HTMLInputElement | null;
    if (!input) return;
    try { input.showPicker(); } catch { input.click(); }
  };

  // Space plays, I and O set the start and end of the selected line.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // A splitter (or anything else) that used the key already (DUB-18: ↓ on a splitter also picked the next line).
      if (e.defaultPrevented) return;
      if (isCovered()) return;
      // The lines load again once the new video is made: edits now would be lost (DUB-18).
      if (recutting || live.state === "copying") return;
      const k = e.key.toLowerCase(), mod = modKey(e);
      // Save works while typing too, so a change being typed can be saved (DUB-53).
      if (mod && k === "s") {
        e.preventDefault();
        saveTyped();
        return;
      }
      const z = k === "z", y = k === "y";
      if (mod && (z || y)) {
        // The search box keeps its own undo; everywhere else it's the script's.
        if ((e.target as HTMLElement | null)?.closest?.("input[type=search]")) return;
        e.preventDefault();
        // A time or a name being typed is taken first, and then undone. The cursor stays in the field, or goes to the
        // same one of the line that's picked now: on the page, Backspace would remove that line (B14).
        const field = e.target instanceof HTMLElement && isTyping(e.target) ? e.target : null;
        if (field && !(field instanceof HTMLTextAreaElement)) field.blur();
        const l = undo(z && !e.shiftKey);
        if (field && (l || line)) { typeIn.current = { line: (l || line)!.id, field: field.id }; setReveals((n) => n + 1); }
        return;
      }
      if (isTyping(e.target)) return;
      if (mod && !e.shiftKey && "acxv".includes(k) && k.length === 1) {
        // Text picked on the page copies as text.
        if (k === "c" && String(getSelection?.() ?? "")) return;
        e.preventDefault();
        if (k === "a") { area.current = "lines"; setTicked(shown.map(({ l }) => l.id)); }
        else if (k === "c") copy();
        else if (k === "x") cut();
        else paste();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // A box or a slider reached with Tab keeps the keys that work it; after a click they are the editor's (B11).
      if (tabbed.current && e.target instanceof HTMLElement && (e.key === " " ? e.target.matches("input") : e.key.startsWith("Arrow") && e.target.matches("input[type=range]"))) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (area.current === "chars") removeChars(); else remove();
      } else if (e.key === "Escape") { setTicked([]); setTickedChars([]); }
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); step(e.key === "ArrowUp" ? -1 : 1); }
      else if (e.key === " ") { e.preventDefault(); togglePlay(); }
      else if (line && (e.key === "i" || e.key === "I")) change((s) => setIn(s, line.id, playhead.ms));
      else if (line && (e.key === "o" || e.key === "O")) change((s) => setOut(s, line.id, playhead.ms, lengthMs));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  /** What has the focus got it from the keyboard. */
  const tabbed = useRef(false);
  useEffect(() => {
    const press = () => { tabbed.current = false; };
    const tab = (e: KeyboardEvent) => { if (e.key === "Tab") tabbed.current = true; };
    addEventListener("pointerdown", press, true);
    addEventListener("keydown", tab, true);
    return () => { removeEventListener("pointerdown", press, true); removeEventListener("keydown", tab, true); };
  }, []);

  /** What the marked cuts do to each line it changes: null = removed, else the part that stays. */
  // With the bits under 1 s the cuts leave, as the new video drops them too.
  const taken = useMemo(() => effectiveCuts(live.clip?.parts ?? [[0, lengthMs]], cuts), [cuts, live.clip, lengthMs]);
  goneRef.current = taken;
  const fates = useMemo(() => {
    const m = new Map<string, [number, number] | null>();
    if (taken.length) for (const l of script.lines) {
      const a = afterCuts(l.startMs, l.endMs, taken);
      if (!a || a[0] !== l.startMs || a[1] !== l.endMs) m.set(l.id, a);
    }
    return m;
  }, [taken, script.lines]);
  /** What the voices are made from: a change of anything else leaves them as they are. */
  const linesOf = (x: Script | null) => JSON.stringify((x?.lines ?? []).map((l) => [l.id, l.startMs, l.endMs, l.character]));
  const save = async (cutOk = false) => {
    if (!saved) return settle(false);
    // Said before the "can't be undone" question, not after it (B8).
    if (cuts.length && !partsWithout(live.clip?.parts ?? [[0, lengthMs]], cuts).length) {
      setError(t("editor.keep_a_second"));
      return settle(false);
    }
    // The video stops while it saves (Jakub, 21 Dec 03:40: "when saving with ctrl+s, pause the video").
    player.current?.pause();
    if (cuts.length && !cutOk) return setAskCut(true);
    setAskCut(false);
    setSaving(true);
    setError("");
    try {
      if (dirty || !cuts.length) {
        const s = await projects.saveScript(project.id, script);
        setSaved(s);
        // What was changed while it was saving stays, and so do the spaces around a text being typed (B18).
        if (current.current === script) setScript(asTyped(s, script));
        await checkVoices().catch(() => undefined);
      }
      if (cuts.length) {
        const parts = partsWithout(live.clip?.parts ?? [[0, lengthMs]], cuts);
        if (!parts.length) throw "@no_part_left";
        await recut(parts);
      } else {
        setStatus(t("editor.saved"));
        settle(true);
      }
    } catch (err) {
      setError(t("editor.save_failed", { reason: reason(err) }));
      settle(false);
    } finally {
      setSaving(false);
    }
  };
  useSaver(saver, () => new Promise((done) => {
    settle(false);
    waiting.current = done;
    saveTyped();
  }));
  // Once what was typed is in the script: Ctrl+S saves after the screen is drawn again.
  useEffect(() => { if (saveKey > 0 && !saving && (unsaved || waiting.current)) void save(); }, [saveKey]); // eslint-disable-line react-hooks/exhaustive-deps
  /** A time or a name counts when its field is left: leaves it, and goes back to it (finding 168). */
  const takeTyped = () => {
    const field = document.activeElement;
    if (!(field instanceof HTMLElement) || !isTyping(field) || field instanceof HTMLTextAreaElement) return;
    field.blur();
    if (field.isConnected) field.focus({ preventScroll: true });
  };
  /** Saves, with what is being typed: once that is in the script and the screen is drawn again. */
  const saveTyped = () => { takeTyped(); setSaveKey((n) => n + 1); };
  const discard = () => { take({ s: saved ?? current.current, c: [] }); setStatus(""); setRenaming(null); };
  // The marks stay until the cut is done, but they are saved.
  const unsaved = (dirty || cuts.length > 0 || !!typed) && !recutting;
  // What Save will do to the voices, said until it's done (Jakub, 20 Dec 22:48: "status bar with 'Save to ....'").
  const voicesStale = voices.length > 0 && (cuts.length > 0 || linesOf(script) !== linesOf(saved));
  const saveTo = !voicesStale ? "" : cuts.length > 0 ? t("editor.save_cut_then") : t("editor.save_then");
  const gone = lines.filter((l) => fates.get(l.id) === null);
  const shortened = lines.filter((l) => fates.get(l.id));
  // The lines a delete removes or shortens, as a list that scrolls when there are many (Jakub, 16 Dec).
  const affected = (kind: "gone" | "short", ls: Line[]) => ls.length > 0 && (
    <section className="hit-group" data-group={kind}>
      <h3 className="hit-h">{kind === "gone" ? t("editor.removed_n", { n: ls.length }) : t("editor.shortened_n", { n: ls.length })}</h3>
      {ls.map((l) => {
        const c = who(l.character), to = fates.get(l.id);
        return (
          <div key={l.id} className="hit" data-hit={kind}>
            <span className="mono hit-n">{lines.indexOf(l) + 1}</span>
            <span className="hit-who"><CharTag name={c?.name ?? t("common.unassigned")} colour={c?.colour ?? "var(--grey)"} role={c ? undefined : "unassigned"} /></span>
            <span className="hit-text">{l.text || t("editor.no_text")}</span>
            {to && <span className="mono hit-to" title={t("editor.new_times")}>{clock(shifted(to[0], taken))}–{clock(shifted(to[1], taken))}</span>}
          </div>
        );
      })}
    </section>
  );

  // What the rows can do, always what it is now: a row is drawn again only when it looks different (B33).
  const acts = useRef<RowActs | null>(null);
  acts.current = {
    click: (l, e) => { area.current = "lines"; if (e.ctrlKey || e.metaKey) tick(l); else if (e.shiftKey) tickTo(l); else pick(l); },
    toggle,
    menu: (l, x, y) => {
      pick(l, true);
      setMenu({ x, y, label: t("editor.line_actions"), items: [
        moveToItem(script, withTicked(script, l, ticked), moveTo),
        // Merge with next line only with one line (or none) ticked (Jakub, 17 Dec 15:04).
        ticked.length >= 2
          ? { label: t("editor.merge_selected"), icon: "merge" as const, onSelect: mergeTicked }
          : { label: t("editor.merge_next"), icon: "merge" as const, onSelect: () => mergeWithNextLine(l), disabled: !nextRow(l) },
        // Remove from the list's menu too (Jakub, 17 Dec 23:02), named like the timeline's (23:20); more than one asks first.
        // On a line that isn't ticked it's about that line (B29).
        withTicked(script, l, ticked).length >= 2
          ? { label: t("editor.remove_selected"), icon: "trash" as const, onSelect: () => setAskLines(true), danger: true }
          : { label: t("editor.remove_line"), icon: "trash" as const, onSelect: () => removeOne(l), danger: true },
      ] });
    },
  };
  const [rowActs] = useState<RowActs>(() => ({
    click: (l, e) => acts.current!.click(l, e), toggle: (l) => acts.current!.toggle(l), menu: (l, x, y) => acts.current!.menu(l, x, y),
  }));
  const characters = useMemo(() => new Map<string | null, Character>(script.characters.map((c) => [c.id, c])), [script.characters]);
  const tickedIds = useMemo(() => new Set(ticked), [ticked]);

  const asked = who(asking);
  const ch = who(selChar);
  // One ticked character is the one Merge and Remove act on, as with lines (B28).
  const char = tickedChars.length === 1 ? who(tickedChars[0]) : ch;

  return (
    <main className="main editor" data-covered>
      {/* The voices are made only once every model is here: without them it quietly did nothing (DUB-67). */}
      <MakingVoices voicing={voicing} asking={askCut || (askLines && ticked.length >= 2) || !!askingMany || !!asked || !!askMerge}>
        {recutting
          ? <Dialog kind="working" title={t("editor.cutting")} pane extra={<DialogProgress percent={live.percent ?? 0} label={t("editor.cutting")} />} />
          : <ModelsNeeded speech={speech}>{askVoices && needsVoices && <AskVoices onYes={makeVoices} onNo={() => setAskVoices(false)} />}</ModelsNeeded>}
      </MakingVoices>
      {/* Saved sizes give way in a small window, so the video and the lines list keep room (DUB-18). */}
      <div className="editor-body" style={{
        // The video keeps its 480 px (16 Dec); the lines give way in the smallest window (960 wide), so nothing runs off the right (B22).
        gridTemplateColumns: `minmax(min(300px, 100% - ${SIDE_MIN + 1}px), ${sizes.w}px) 1px minmax(${SIDE_MIN}px, 1fr)` }}>
        <section aria-label={t("editor.both")} className="editor-lines">
          <div style={{ height: `min(${sizes.ch}px, 45%)`, flexShrink: 0, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div className="ed-tools">
              <h2 className="h2">{t("common.characters")}</h2><span className="count">{script.characters.length}</span>
              <span className="grow" />
              <button type="button" className="tb" disabled={tickedChars.length < 2 && (!char || script.characters.length < 2)}
                aria-label={tickedChars.length >= 2 ? t("editor.merge_selected_n", { n: tickedChars.length }) : t("editor.merge_character")} aria-haspopup={tickedChars.length >= 2 ? undefined : "menu"}
                title={tickedChars.length >= 2 ? t("editor.merge_ticked_characters") : t("editor.merge_character_hint")}
                onClick={(e) => { if (tickedChars.length >= 2) return mergeTickedChars(); if (!char) return; const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 4, label: t("editor.merge_name_into", { name: char.name }), items: script.characters.filter((o) => o.id !== char.id).map((o) => ({ label: t("editor.merge_into_name", { name: o.name }), icon: "merge" as const, onSelect: () => mergeChar(char, o) })) }); }}>
                <Icon name="merge" /><span className="ed-t">{tickedChars.length >= 2 ? t("editor.merge_selected_n", { n: tickedChars.length }) : t("editor.merge")}</span>
              </button>
              <button type="button" className="tb" onClick={onAddCharacter} disabled={full || tickedChars.length >= 2} data-why={full || undefined} aria-label={t("editor.add_character")} title={full ? t("editor.characters_max", { max: CHARACTERS_MAX }) : t("editor.add_character")}><Icon name="plus" /><span className="ed-t">{t("common.add")}</span></button>
              <button type="button" className="tb" disabled={!char && tickedChars.length < 2} aria-label={tickedChars.length >= 2 ? t("editor.remove_characters_n", { n: tickedChars.length }) : t("editor.remove_character")}
                title={tickedChars.length >= 2 ? t("editor.remove_characters_n", { n: tickedChars.length }) : t("editor.remove_character")}
                onClick={removeChars}><Icon name="trash" /><span className="ed-t">{tickedChars.length >= 2 ? t("editor.remove_n", { n: tickedChars.length }) : t("common.remove")}</span></button>
            </div>
            <div className="th" style={{ gridTemplateColumns: CHAR_COLS }}>
              <label className="tick-cell"><TickAll label={t("editor.tick_characters")} all={script.characters.length > 0 && tickedChars.length === script.characters.length} some={tickedChars.length > 0}
                onChange={(on) => { area.current = "chars"; setTickedChars(on ? script.characters.map((c) => c.id) : []); }} /></label>
              <span className="c-num">#</span><span className="c-mid">{t("common.colour")}</span><span>{t("common.name")}</span>
            </div>
            <div role="listbox" aria-label={t("common.characters")} className="ed-chars">
              {script.characters.map((c, i) => (
                <div key={c.id} role="option" aria-selected={c.id === selChar} data-ticked={tickedChars.includes(c.id) || undefined} className="ed-row" style={{ gridTemplateColumns: speaking.has(c.id) ? CHAR_COLS : `${CHAR_COLS} auto` }}
                  onClick={(e) => { area.current = "chars"; if (e.ctrlKey || e.metaKey) tickChar(c); else if (e.shiftKey) tickCharsTo(c); else setSelChar(c.id); }}
                  onContextMenu={(e) => { e.preventDefault(); pickChar(c.id); charMenu(e.clientX, e.clientY, c); }}>
                  <label className="tick-cell" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={t("editor.tick", { name: c.name })} checked={tickedChars.includes(c.id)}
                    onChange={() => toggleChar(c)} /></label>
                  <span className="mono c-num" style={{ color: "var(--muted)" }}>{i + 1}</span>
                  <input type="color" id={`colour-${c.id}`} className="swatch c-mid" aria-label={t("editor.colour_of", { name: c.name })} title={t("editor.change_colour")} value={c.colour.toLowerCase()}
                    onClick={(e) => { e.stopPropagation(); pickChar(c.id); }} onChange={(e) => edit(setColour(script, c.id, e.target.value), `colour:${c.id}`)} />
                  {renaming === c.id
                    ? <CharacterName character={c} onTyped={onTyped} onDone={(n) => {
                        const name = n?.trim() ?? "";
                        setRenaming(null);
                        if (!name || name === c.name) return;
                        // Names are unique (Save refuses two the same), so say so now (DUB-18).
                        if (script.characters.some((o) => o.id !== c.id && o.name.toLowerCase() === name.toLowerCase())) return setError(t("editor.name_used", { name }));
                        edit(renameCharacter(script, c.id, name));
                      }} />
                    : (
                      <button type="button" className="ed-name who" title={t("common.rename")} aria-label={t("common.rename_name", { name: c.name })} style={{ "--who": c.colour } as CSSProperties}
                        // Ctrl+click and Shift+click tick it, as beside the name (B42).
                        onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.stopPropagation(); renameChar(c.id); }}>
                        {c.name}
                      </button>
                    )}
                  {!speaking.has(c.id) && <span className="pill" data-warn title={t("editor.not_needed")}>{t("editor.no_lines")}</span>}
                </div>
              ))}
              {script.characters.length === 0 && <Empty title={t("editor.no_characters")}>{t("editor.press_add")}</Empty>}
            </div>
          </div>
          <Splitter label={t("editor.resize_characters")} axis="y" value={sizes.ch} min={LIMITS.ch[0]} max={LIMITS.ch[1]} onChange={size("ch")} />
          <div className="ed-tools">
            <h2 className="h2">{t("common.lines")}</h2><span className="count">{lines.length}</span>
            {/* The buttons wrap under it in a small window instead of squeezing it (B17). */}
            <div className="ed-search"><SearchField label={t("editor.search_lines")} value={search} onChange={setSearch} width="100%" /></div>
            <button type="button" className="tb" disabled={ticked.length < 2 && !nextRow(target)} onClick={mergeNext}
              title={ticked.length >= 2 ? t("editor.merge_ticked_lines") : t("editor.merge_line_hint")}><Icon name="merge" /><span className="ed-t">{ticked.length >= 2 ? t("editor.merge_n", { n: ticked.length }) : t("editor.merge")}</span></button>
            <button type="button" className="tb" onClick={addHere} disabled={lengthMs < 200 || ticked.length >= 2} aria-label={t("editor.add_line")} title={t("editor.add_line")}><Icon name="plus" /><span className="ed-t">{t("common.add")}</span></button>
            <button type="button" className="tb" disabled={!target && ticked.length < 2} aria-label={ticked.length >= 2 ? t("editor.remove_lines_n", { n: ticked.length }) : t("editor.remove_line")}
              title={ticked.length >= 2 ? t("editor.remove_lines_key", { n: ticked.length }) : t("editor.remove_line_key")} onClick={() => remove()}><Icon name="trash" /><span className="ed-t">{ticked.length >= 2 ? t("editor.remove_n", { n: ticked.length }) : t("common.remove")}</span></button>
          </div>
          <div className="th ed-line-cols">
            {/* Only the lines the search shows (DUB-18: Remove took hidden ones too). */}
            <label className="tick-cell"><TickAll label={t("editor.tick_lines")} all={shown.length > 0 && shown.every(({ l }) => ticked.includes(l.id))} some={ticked.length > 0}
              onChange={(on) => { area.current = "lines"; setTicked(on ? shown.map(({ l }) => l.id) : []); }} /></label>
            <span className="c-num">#</span><span className="c-mid ed-in">{t("editor.start")}</span><span>{t("common.character")}</span><span>{t("editor.text")}</span>
          </div>
          <div role="listbox" aria-label={t("common.lines")} className="ed-lines">
            {shown.map(({ l, n }) => (
              <LineRow key={l.id} line={l} n={n} character={characters.get(l.character)} selected={l.id === selLine} ticked={tickedIds.has(l.id)} fate={fates.get(l.id)} act={rowActs} />
            ))}
            {lines.length === 0 && <Empty title={t("editor.no_lines_yet")}>{t("editor.no_lines_text")}</Empty>}
            {lines.length > 0 && !shown.length && <Empty>{t("editor.no_lines_with", { q: search.trim() })}</Empty>}
          </div>
        </section>
        <Splitter label={t("editor.resize_lines")} axis="x" value={sizes.w} min={LIMITS.w[0]} max={LIMITS.w[1]} onChange={size("w")} />
        <div className="editor-side">
          {/* The video and its play bar, sized by the bar under them (Jakub, 21 Dec 03:40). */}
          <div className="stage-box" style={{ height: `min(${sizes.vid}px, max(${STAGE_MIN}px, 100% - ${FORM_MIN + 1}px))` }}>
          <div className="stage">
            {cantPlay ? <p role="alert">{cantPlayText()}</p> : video
              ? <video ref={player} src={video} preload="auto" aria-label={t("editor.video_of", { name: project.name })} onClick={togglePlay}
                onError={() => { setBroken(video); setPlaying(false); }}
                onContextMenu={(e) => e.preventDefault()}
                onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onSeeked={() => setSeeks((n) => n + 1)}
                onLoadedMetadata={(e) => { if (reloading.current) { reloading.current = false; e.currentTarget.currentTime = playhead.ms / 1000; } }}
                onTimeUpdate={(e) => { if (!reloading.current) playhead.move(e.currentTarget.currentTime * 1000); }} />
              : <span>{videoError || t("editor.loading")}</span>}
            {!cantPlay && <Subtitles lines={lines} characters={script.characters} picked={selLine} playhead={playhead} />}
          </div>
          <div className="stage-bar">
            <button type="button" className="tp" aria-label={t("editor.previous")} title={t("editor.previous")} disabled={at <= 0} onClick={() => step(-1)}><Icon name="prev" /></button>
            <button type="button" className="tp" aria-label={playing ? t("common.pause") : t("common.play")} title={playing ? t("editor.pause_key") : t("editor.play_key")} disabled={cantPlay} onClick={togglePlay}><Icon name={playing ? "pause" : "play"} /></button>
            <button type="button" className="tp" aria-label={t("editor.next")} title={t("editor.next")} disabled={at >= lines.length - 1} onClick={() => step(1)}><Icon name="next" /></button>
            <button type="button" className="tp" aria-label={t("editor.loop")} title={t("editor.loop_hint")} aria-pressed={loop} onClick={() => setLoop((x) => !x)}><Icon name="loop" /></button>
            <TimeNow playhead={playhead} />
            <span className="mono player-long">/ {length(live.lengthMs)}</span>
            <span className="grow" />
            <VolumeControl {...level} />
          </div>
          </div>
          <Splitter label={t("editor.resize_video")} axis="y" value={sizes.vid} min={LIMITS.vid[0]} max={LIMITS.vid[1]} onChange={size("vid")} />
          <div className="ed-side-body">
            {line ? (
              <LineForm key={line.id} line={line} ticked={ticked} script={script} playhead={playhead} lengthMs={lengthMs} onChange={edit} onTyped={onTyped} />
            ) : (
              <Empty title={t("editor.none_picked")}>{t("editor.pick_line")}</Empty>
            )}
          </div>
        </div>
      </div>
      <Splitter label={t("editor.resize_timeline")} axis="y" sign={-1} value={sizes.tl} min={LIMITS.tl[0]} max={LIMITS.tl[1]} onChange={size("tl")} />
      {/* As high as the video and its form leave room for, and never under 30% of the window (B32). 100% is everything under
          the title bar; the 2 px are the lines around the splitters. */}
      <div style={{ height: `min(${sizes.tl}px, max(30vh, 100% - ${STAGE_MIN + FORM_MIN + 2 + FOOTER}px))`, flexShrink: 0, display: "flex", minHeight: 0 }}>
        <Timeline script={script} lengthMs={lengthMs} playhead={playhead} selected={selLine} ticked={ticked} hides={hides} waveform={wave} cuts={cuts}
          voices={voices} solo={solo} playing={playing} tickedCharacters={tickedChars} onSolo={sound && projects.originals ? { toggle: toggleSolo, can: voices.length > 0 } : undefined}
          act={{
          cutOut: (span) => {
            markCuts(joined([...cutsRef.current, span]));
            // A playhead inside the part moves out of it, past its end, or to its start at the video's end (B9).
            const at = (player.current?.currentTime ?? 0) * 1000;
            if (at >= span[0] && at < span[1]) seek(span[1] < lengthMs - 50 ? span[1] : Math.max(0, span[0] - 1));
            setStatus(t("editor.marked", { from: clock(span[0]), to: clock(span[1]) })); },
          keepPart: (i) => { markCuts(cutsRef.current.filter((_, j) => j !== i)); setStatus(t("editor.kept_part")); },
          seek, select: pick, change, tick: (l, range) => { area.current = "lines"; if (range) tickTo(l); else tick(l); }, addAt, play: playLine, split, mergeNext: mergeOnTrack, mergeSelected: ticked.length >= 2 ? mergeTicked : undefined,
          remove: (ls) => (ls.length >= 2 ? setAskLines(true) : removeOne(ls[0])),
          renameCharacter: (c) => renameChar(c.id),
          pickColour,
          mergeCharacter: (from, into) => { edit(mergeCharacters(script, from.id, into.id)); pickChar(into.id); },
          mergeSelectedCharacters: mergeTickedChars,
          moveTo, duplicate: (ls) => duplicate(ls.map((l) => l.id)), pickLines,
        }} />
      </div>
      <StatusBar messages={error ? errors(error) : [
        message([t("editor.saved"), t("editor.saved_cut")].includes(status) ? "ok" : "info", status),
        unsaved && message("warn", <>{t("common.not_saved")}{saveTo && <span data-save-to>{`. ${saveTo}`}</span>}</>),
        needsVoices && !unsaved && message("warn", t("editor.voices_old")),
        unassigned > 0 && { kind: "warn", text: t("editor.unassigned_keep", { n: unassigned }),
          action: search === t("common.unassigned") ? undefined : { label: t("editor.show_unassigned"), icon: "search", run: () => setSearch(t("common.unassigned")) } },
      ]}>
        {needsVoices && <button type="button" className="btn" disabled={unsaved || saving || recutting} title={unsaved ? t("editor.save_first") : undefined} onClick={makeVoices}>{t("common.regenerate_voices")}</button>}
        <button type="button" className="btn" disabled={!unsaved || saving || recutting} onClick={discard}>{t("editor.discard")}</button>
        <button type="button" className="btn pri" disabled={!unsaved || saving || recutting} title={t("editor.save_key", { key: shortcut("S") })} onClick={saveTyped}>{t("common.save")}</button>
      </StatusBar>
      {unopened && (
        <Dialog kind="failed" role="alertdialog" size="wide" title={t("editor.lines_failed_title")} onClose={onBack} actions={<>
          <button type="button" className="btn" onClick={() => void projects.reveal(project.id).catch(() => undefined)}>{t("common.reveal")}</button>
          <button type="button" className="btn" onClick={onBack}>{t("editor.back_to_projects")}</button>
          <button type="button" className="btn pri" onClick={() => { setUnopened(""); setLoads((n) => n + 1); }}>{t("common.try_again")}</button>
        </>}>{unopened}</Dialog>
      )}
      {askCut && (
        <ConfirmDialog kind="delete" title={t("editor.delete_parts", { n: cuts.length })} yes={t("editor.delete_and_save")} no={t("common.cancel")}
          wide={gone.length + shortened.length > 0} onYes={() => void save(true)} onNo={() => { setAskCut(false); settle(false); }}>
          {gone.length + shortened.length === 0
            ? t("editor.no_way_back")
            : `${t("editor.no_way_back")} ${t("editor.lines_change", { n: gone.length + shortened.length })}`}
          {gone.length + shortened.length > 0 && <div className="hits" role="list" aria-label={t("editor.that_change")}>{affected("gone", gone)}{affected("short", shortened)}</div>}
        </ConfirmDialog>
      )}
      {askLines && ticked.length >= 2 && (
        <ConfirmDialog kind="delete" title={t("editor.remove_lines_ask", { n: ticked.length })} yes={t("editor.remove_lines_yes")} no={t("common.cancel")} onYes={() => removeTicked()} onNo={() => setAskLines(false)}>
          {t("editor.remove_lines_text", { n: ticked.length })}
        </ConfirmDialog>
      )}
      {askMerge && (
        <ConfirmDialog kind="ask" title={t("editor.merge_next_ask")} yes={t("editor.merge")} no={t("common.cancel")} onYes={() => mergeWithNextLine(askMerge[0], true)} onNo={() => setAskMerge(null)}>
          {tWith("editor.merge_next_text", {
            next: <CharTag name={who(askMerge[1].character)?.name ?? ""} colour={who(askMerge[1].character)?.colour ?? "var(--grey)"} />,
            this: <CharTag name={who(askMerge[0].character)?.name ?? ""} colour={who(askMerge[0].character)?.colour ?? "var(--grey)"} />,
          })}
        </ConfirmDialog>
      )}
      {askingMany && (
        <ConfirmDialog kind="delete" title={t("editor.remove_characters_ask", { n: askingMany.length })} yes={t("editor.remove_characters_yes")} no={t("common.cancel")}
          onYes={() => removeTickedChars(askingMany)} onNo={() => setAskingMany(null)}>
          <span className="dialog-tags">{askingMany.map((id) => script.characters.find((c) => c.id === id)).filter((c) => !!c).map((c) => <CharTag key={c.id} name={c.name} colour={c.colour} />)}</span>
          {tWith("editor.their_lines", { unassigned: <RoleTag /> })}
        </ConfirmDialog>
      )}
      {menu && <Menu label={menu.label} at={menu} items={menu.items} onClose={() => setMenu(null)} />}
      {asked && (
        <ConfirmDialog kind="delete" title={tAround("editor.remove_ask", "name", asked.name)} yes={t("editor.remove_character")} no={t("common.cancel")}
          onYes={() => { edit(removeCharacter(script, asked.id)); setSelChar(null); setAsking(null); }} onNo={() => setAsking(null)}>
          {tWith("editor.says_lines", { name: <CharTag name={asked.name} colour={asked.colour} />, n: script.lines.filter((l) => l.character === asked.id).length, unassigned: <RoleTag /> })}
        </ConfirmDialog>
      )}
    </main>
  );
}

interface RowActs {
  click: (l: Line, e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => void;
  toggle: (l: Line) => void;
  menu: (l: Line, x: number, y: number) => void;
}

/** A row of the lines list. */
const LineRow = memo(function LineRow({ line: l, n, character: c, selected, ticked, fate, act }: {
  line: Line; n: number; character?: Character; selected: boolean; ticked: boolean;
  /** What the marked cuts do to it: null = removed, else the part that stays. */
  fate?: [number, number] | null; act: RowActs;
}) {
  return (
    <div role="option" tabIndex={-1} aria-selected={selected} data-line={l.id} data-ticked={ticked || undefined} className="ed-row ed-line-cols"
      data-cut={fate === null ? "gone" : fate ? "short" : undefined}
      title={fate === null ? t("editor.will_go") : fate ? t("editor.will_shorten", { from: clock(fate[0]), to: clock(fate[1]) }) : undefined}
      onClick={(e) => act.click(l, e)}
      onContextMenu={(e) => { e.preventDefault(); act.menu(l, e.clientX, e.clientY); }}>
      <label className="tick-cell" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={t("editor.tick_line", { n })} checked={ticked}
        onChange={() => act.toggle(l)} /></label>
      <span className="mono c-num" style={{ color: "var(--muted)" }}>{n}</span>
      <span className="mono ed-in c-mid" style={{ color: fate ? undefined : "var(--text2)" }}>{clock(fate ? fate[0] : l.startMs)}</span>
      <span className="cut b who" style={{ "--who": c?.colour ?? "var(--muted)" } as CSSProperties}>{c?.name ?? t("common.unassigned")}</span>
      <span className="cut" style={{ color: l.text ? undefined : "var(--muted)" }}>{l.text || t("editor.no_text")}</span>
    </div>
  );
});

/** Says while a field has something typed that isn't taken yet, and that it hasn't when the field goes. */
type OnTyped = (field: string, on: boolean) => void;

function CharacterName({ character, onTyped, onDone }: { character: { name: string }; onTyped: OnTyped; onDone: (name: string | null) => void }) {
  const [v, setV] = useState(character.name);
  useEffect(() => () => onTyped("name", false), [onTyped]);
  return (
    <span style={{ display: "flex", gap: 4, alignItems: "center" }} onClick={(e) => e.stopPropagation()}>
      <input className="fld" aria-label={t("editor.character_name")} autoFocus value={v} maxLength={40} style={{ height: 28, maxWidth: 220 }}
        onFocus={(e) => e.currentTarget.select()} onChange={(e) => { const name = e.target.value.trim(); setV(e.target.value); onTyped("name", !!name && name !== character.name); }} onBlur={() => onDone(v)}
        onKeyDown={(e) => { if (e.key === "Enter") onDone(v); else if (e.key === "Escape") { e.stopPropagation(); onDone(null); } }} />
    </span>
  );
}

/** What would show at this moment, with its character's colour on both ends (DUB-200); the picked line, when it's one of them, stands out. */
function Subtitles({ lines, characters, picked, playhead }: { lines: Line[]; characters: Character[]; picked: string | null; playhead: Playhead }) {
  const at = (ms: number) => lines.filter((l) => l.startMs <= ms && ms < l.endMs && l.text);
  usePlayhead(playhead, (ms) => at(ms).map((l) => l.id).join());
  return (
    <span className="stage-subs">
      {at(playhead.ms).map((l) => <span key={l.id} className="stage-sub" data-picked={l.id === picked || undefined}
        style={{ "--who": characters.find((c) => c.id === l.character)?.colour ?? "var(--grey)" } as CSSProperties}>{l.text}</span>)}
    </span>
  );
}

function TimeNow({ playhead }: { playhead: Playhead }) {
  return <span className="mono" data-time style={{ marginLeft: 8 }}>{usePlayhead(playhead, clock)}</span>;
}

/** No character's id: the ticked lines have different ones. */
const DIFFERENT = "different";

/** The selected line: character, text, Start, End. Times are typed (Enter or leaving the field), nudged by 0.5 s or with ↑ ↓ by 0.1 s, or set to the playhead. */
function LineForm({ line, ticked, script, playhead, lengthMs, onChange, onTyped }: {
  line: Line; ticked: string[]; script: Script; playhead: Playhead; lengthMs: number; onChange: (s: Script, key?: string) => void; onTyped: OnTyped;
}) {
  // With this line among several ticked, Character is theirs: what it shows and what it changes. Empty when they differ.
  // With only others ticked, it's this line's (B9).
  const theirs = ticked.length >= 2 && ticked.includes(line.id) ? script.lines.filter((l) => ticked.includes(l.id)) : [line];
  const character = theirs.every((l) => l.character === theirs[0].character) ? theirs[0].character ?? "" : DIFFERENT;
  return (
    <section aria-label={t("editor.selected_line")} className="ed-form">
      <div>
        <label className="ilb" htmlFor="ln-who">{t("common.character")}</label>
        {/* Our own list, so the name stays plain text with its colour in a square, in the list too (Jakub, 17 Dec 03:42). */}
        <Select id="ln-who" label={t("common.character")} className="who-pick" value={character}
          onChange={(v) => onChange(theirs.reduce((s, l) => updateLine(s, l.id, { character: v || null }), script))}
          options={[{ value: "", label: t("common.unassigned"), swatch: "transparent" }, ...script.characters.map((c) => ({ value: c.id, label: c.name, swatch: c.colour }))]} />
      </div>
      <div>
        <label className="ilb" htmlFor="ln-text">{t("editor.text")}</label>
        <textarea id="ln-text" className="fld" rows={2} maxLength={TEXT_MAX} value={line.text} placeholder={t("editor.say")}
          onChange={(e) => onChange(updateLine(script, line.id, { text: e.target.value }), `text:${line.id}`)} />
      </div>
      <div className="ed-times">
        <TimeField id="ln-in" label={t("editor.start")} keyName="I" ms={line.startMs} onSet={(ms) => onChange(setIn(script, line.id, ms))} playhead={playhead} onTyped={onTyped} />
        <TimeField id="ln-out" label={t("editor.end")} keyName="O" ms={line.endMs} onSet={(ms) => onChange(setOut(script, line.id, ms, lengthMs))} playhead={playhead} onTyped={onTyped} />
      </div>
    </section>
  );
}

function TimeField({ id, label, keyName, ms, playhead, onSet, onTyped }: { id: string; label: string; keyName: string; ms: number; playhead: Playhead; onSet: (ms: number) => void; onTyped: OnTyped }) {
  const [text, setText] = useState(clock(ms));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(clock(ms)); setBad(false); }, [ms]);
  useEffect(() => () => onTyped(id, false), [onTyped, id]);
  // The message goes under the field, where a small window may have no room left: it scrolls into view (B41).
  const error = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (bad) error.current?.scrollIntoView?.({ block: "nearest" }); }, [bad]);
  const show = (to: string) => { setText(to); setBad(false); };
  /** Takes what is typed, `more` ms later. */
  const commit = (more = 0) => {
    onTyped(id, false);
    // Shown rounded to 0.1 s: leaving it as shown keeps the exact time (DUB-18).
    const v = text === clock(ms) ? ms : parseClock(text);
    if (v === null) { setBad(true); return; }
    if (v + more !== ms) onSet(v + more);
    show(clock(ms));
  };
  return (
    <div>
      <label className="ilb" htmlFor={id}>{label}</label>
      <span className="fld fld-mask mono ed-time" aria-invalid={bad || undefined}>
        <button type="button" className="fld-btn mono" aria-label={t("editor.earlier_label", { label })} title={t("editor.earlier", { label })} onClick={() => onSet(Math.max(0, ms - 500))}>−0.5</button>
        <span className="fld-sep" />
        <input id={id} value={text} aria-invalid={bad || undefined} aria-describedby={bad ? `${id}-e` : undefined}
          onChange={(e) => { const to = e.target.value; show(to); onTyped(id, to !== clock(ms) && parseClock(to) !== null); }} onBlur={() => commit()}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); commit(e.key === "ArrowUp" ? 100 : -100); }
            // What was typed is given up (B40).
            else if (e.key === "Escape") { show(clock(ms)); onTyped(id, false); }
          }} />
        <span className="fld-sep" />
        <button type="button" className="fld-btn mono" aria-label={t("editor.later_label", { label })} title={t("editor.later", { label })} onClick={() => onSet(ms + 500)}>+0.5</button>
        <span className="fld-sep" />
        <FieldButton icon="playhead" label={t("editor.to_playhead", { label })} title={t("editor.to_playhead_key", { label, key: keyName })} onClick={() => onSet(playhead.ms)} />
      </span>
      {bad && <span ref={error} id={`${id}-e`} className="err">{t("editor.type_time")}</span>}
    </div>
  );
}
