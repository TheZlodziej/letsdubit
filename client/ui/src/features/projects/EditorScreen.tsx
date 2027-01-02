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
  addCharacter, addLine, asTyped, changedLine, clock, isSaved, mergeCharacters, mergeLines, nextOfCharacter, removeLines, parseClock, removeCharacter, removeLine, renameCharacter, sameScript, setColour, setIn, setOut,
  splitLine, updateLine, copyLines, duplicateLines, pasteLines, type CopiedLine,
} from "../editor/script";

/** Lines copied with Ctrl+C or Ctrl+X, kept while the app runs so they paste in another project too (DUB-53). */
let copied: CopiedLine[] = [];

/** The most letters a line can have; the core refuses more when saving. */
const TEXT_MAX = 500;
import { length } from "./format";
import { Select } from "../../components/Select";
import { CharTag, RoleTag } from "../../components/CharTag";
import { t, tWith, tAround, reason } from "../../language";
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

export function EditorScreen({ project, projects, clipboard, sound, speech, onDirty, saver }: {
  project: Project; projects: ProjectsPort; clipboard?: ClipboardPort; sound?: SoundPort;
  /** Asks for any missing model before the project can be edited (DUB-67). */
  speech?: SpeechPort; onDirty: (dirty: boolean) => void; saver?: Saver;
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
  const [saving, setSaving] = useState(false);
  /** Counts presses of Ctrl+S. */
  const [saveKey, setSaveKey] = useState(0);
  const [sizes, setSizes] = useState<Sizes>(loadSizes);
  const player = useRef<HTMLVideoElement>(null);
  /** Play line: the line it stops at the end of, wherever that is by then (B44). */
  const only = useRef<string | null>(null);
  /** Loop: the picked line, read while playing. */
  const looping = useRef<Line | null>(null);

