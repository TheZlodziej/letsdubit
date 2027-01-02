import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BAR, STEP } from "../record/WaveBars";
import { Slider } from "../../components/Slider";
import { Icon } from "../../components/Icon";
import { usePlayhead, type Playhead } from "../../components/playhead";
import { holdCursor } from "../../components/holdCursor";
import { isCovered, isTyping, modName } from "../../components/keys";
import { Splitter } from "./Splitter";
import { Menu, type MenuItem } from "../../components/Menu";
import type { Character, Line, OriginalVoice, Script } from "../../ports";
import { CHARACTERS_MAX, clock, moveLine, nextOfCharacter, setIn, setOut, snap, snapMove, updateLine } from "./script";
import { t } from "../../language";
import { store, stored } from "../../components/stored";

/** The names' column: 180 px until it's resized, then that width, kept (Jakub, 25 Dec, DUB-147). */
const NAMES = { key: "letsdubit.editor.namesWidth", normal: 180, min: 140, max: 400 };
const savedNames = () => { const n = Number(stored(NAMES.key)); return n >= NAMES.min && n <= NAMES.max ? n : NAMES.normal; };
const PAD = 12;
/** A track's height, as in app.css (.tl-lane). */
const LANE = 34;
const ZOOM = { min: 4, max: 400 };
const SNAP_PX = 8;
/** The shortest part that can be picked; a click that slips a little is shorter (B23). */
const PART_MIN_MS = 200;
/** Lines and time marks this far out of view are drawn too, so scrolling shows no gaps (B33). */
const BEYOND_PX = 400;
const WAVE_PER_SECOND = 50;
const FOLLOW = "letsdubit.editor.follow";

type Drag = { id: string; mode: "move" | "in" | "out"; x: number; y: number; sx: number; sy: number; last: { clientX: number; clientY: number }; line: Line; lane: number; /** How far down its track the press was. */ inLane: number; moved: boolean; /** It went sideways, so its time changes too (B20). */ sideways: boolean; key: string };
type Lane = { id: string | null; name: string; colour: string };

/** Move to › New character…, then each other character (Jakub, 17 Dec 03:20); for several lines, all but one they all have. */
export function moveToItem(script: Script, ls: Line[], moveTo: (ls: Line[], to: Character | null) => void): MenuItem {
  return {
    label: t("timeline.move_to"), icon: "users", items: [
      // First, so it's easy to find among many characters (Jakub, 17 Dec 03:37).
      { label: t("timeline.new_character"), icon: "plus", disabled: script.characters.length >= CHARACTERS_MAX, onSelect: () => moveTo(ls, null) },
      ...script.characters.filter((c) => ls.some((l) => l.character !== c.id)).map((c) => ({ label: c.name, icon: "users" as const, swatch: c.colour, onSelect: () => moveTo(ls, c) })),
    ],
  };
}

export function duplicateItem(ls: Line[], duplicate: (ls: Line[]) => void): MenuItem {
  return { label: ls.length >= 2 ? t("timeline.duplicate_selected") : t("timeline.duplicate"), icon: "copy", onSelect: () => duplicate(ls) };
}

export function removeItem(ls: Line[], remove: (ls: Line[]) => void): MenuItem {
  return { label: ls.length >= 2 ? t("timeline.remove_selected") : t("timeline.remove"), icon: "trash", onSelect: () => remove(ls), danger: true };
}

/** The lines a right-click on `l` is about: all the ticked ones when it's one of them, else only itself (DUB-88). */
export const withTicked = (script: Script, l: Line, ticked: string[]) => (ticked.includes(l.id) ? script.lines.filter((x) => ticked.includes(x.id)) : [l]);

/** A character's merge: with several ticked, only Merge selected (Jakub, 21 Dec 03:40), else into each other one. */
export function mergeItem(script: Script, c: Character, ticked: number, selected: (() => void) | undefined, into: (from: Character, into: Character) => void): MenuItem[] {
  if (ticked >= 2 && selected) return [{ label: t("timeline.merge_selected_n", { n: ticked }), icon: "merge", onSelect: selected }];
  if (script.characters.length < 2) return [];
  return [{
    label: t("timeline.merge_into"), icon: "merge",
    items: script.characters.filter((o) => o.id !== c.id).map((o) => ({ label: o.name, icon: "users", swatch: o.colour, onSelect: () => into(c, o) })),
  }];
}

interface TimelineActions {
  seek: (ms: number) => void;
  /** Picks a line; `stay` keeps the playhead where it is (a right-click, B25, or a press on a line it's already on, DUB-106). */
  select: (l: Line, stay?: boolean) => void;
  /** Ctrl+click (⌘ on a Mac) ticks a line, Shift+click the lines up to it, as in the list (DUB-53). */
  tick?: (l: Line, range: boolean) => void;
  /** A change made by dragging; `f` gets the latest script. Changes with the same `key` undo as one. */
  change: (f: (s: Script) => Script, key?: string) => void;
  addAt: (character: string | null, ms: number) => void;
  play: (l: Line) => void;
  split: (l: Line) => void;
  /** Merges the line with its character's next one, the next on its track (Jakub, 26 Dec). */
  mergeNext: (l: Line) => void;
  /** With two or more lines ticked, the menu offers this instead of Merge with next line (Jakub, 17 Dec 15:04). */
  mergeSelected?: () => void;
  /** Removes these lines: just the one clicked, or all the ticked ones. */
  remove: (ls: Line[]) => void;
  renameCharacter: (c: Character) => void;
  pickColour: (c: Character) => void;
  mergeCharacter: (from: Character, into: Character) => void;
  /** Merges the ticked characters into the one picked first (DUB-63). */
  mergeSelectedCharacters?: () => void;
  /** Gives the lines to another character, or (null) to a new one (DUB-29). */
  moveTo: (ls: Line[], to: Character | null) => void;
  duplicate: (ls: Line[]) => void;
  /** Ticks exactly these lines: the ones in the picked part of the video (DUB-88). */
  pickLines: (ids: string[]) => void;
  /** Marks a part of the video (playback time) to cut out; `null` puts a marked part back. */
  cutOut?: (span: [number, number]) => void;
  keepPart?: (index: number) => void;
}

/**
 * The original sound, one track per character (and Unassigned), a block per line,
 * and the playhead. Click or drag the ruler to move the playhead; drag a block to
 * move it (up or down to another character), or its edges to change start and end;
 * right-click for more. Drag across the empty part of any track to pick a part of
 * the video and the lines in it. Ctrl + wheel zooms.
 */
export function Timeline({ script, lengthMs, playhead, selected, ticked = [], hides, waveform, act, cuts = [], voices = [], solo = [], onSolo, playing = false, tickedCharacters = [] }: {
  script: Script; lengthMs: number; playhead: Playhead; selected: string | null; waveform: Uint8Array | null; act: TimelineActions;
  /** The video is playing: the tracks follow the playhead only with Follow playhead on (DUB-63). */
  playing?: boolean;
  /** Characters ticked in the list: with two or more, a lane's menu offers Merge selected (N) (DUB-63). */
  tickedCharacters?: string[];
  /** Lines ticked in the list, shown ticked here too. */
  ticked?: string[];
  /** Whether the search hides a line in the list: it's dimmed here (DUB-219). */
  hides?: (l: Line) => boolean;
  /** Parts marked to cut out (playback time); they're made when the project is saved. */
  cuts?: [number, number][];
  /** Each line's own voice, drawn in its block (DUB-57). */
  voices?: OriginalVoice[];
  /** The characters soloed: only they are heard. */
  solo?: string[];
  /** The headphones (Solo) on a lane; without it there are none. */
  onSolo?: { toggle: (c: Character) => void; can: boolean };
}) {
  // A part of the video picked by dragging across a track.
  const [range, setRange] = useState<[number, number] | null>(null);
  const picking = useRef<number | null>(null);
  const picked = useRef<[number, number] | null>(null);
  /** The lines ticked before the press, until the picked part is long enough to tick its own (B23). */
  const tickedBefore = useRef<string[]>([]);
  // The last press became a drag: the click that ends it isn't one that moves the playhead.
  const dragged = useRef(false);
  // A marked cut picked by clicking it, to bring back (un-mark) before saving.
  const [pickedCut, setPickedCut] = useState<number | null>(null);
  useEffect(() => { setPickedCut(null); }, [cuts.length]);
  // A new video (after Save) or no marks left (Discard): the picked part no longer means anything (B5).
  const none = cuts.length === 0;
  useEffect(() => { if (none) dropRange(); }, [none, lengthMs]);
  const inRange = ([a, b]: [number, number]) => script.lines.filter((l) => l.startMs < b && l.endMs > a);
  /** Lets go of the picked part, and of the lines it ticked. */
  const dropRange = () => {
    if (!range) return;
    setRange(null);
    act.pickLines([]);
  };
  // Its lines were merged, removed or unticked: the part goes too (DUB-88).
  const holds = !!range && inRange(range).some((l) => ticked.includes(l.id));
  const held = useRef(false);
  useEffect(() => {
    if (held.current && !holds && picking.current === null) setRange(null);
    held.current = holds;
  }, [holds]);
  const bringBack = () => {
    if (pickedCut === null) return;
    act.keepPart?.(pickedCut);
    setPickedCut(null);
  };
  const [zoom, setZoom] = useState(40);
  const [top, setTop] = useState<string | null>(null);
  const [snapOn, setSnapOn] = useState(true);
  // Off unless ticked, kept between visits (Jakub, 21 Dec 03:40: "auto scroll on play should be an option").
  const [follow, setFollowNow] = useState(() => stored(FOLLOW) === "1");
  const setFollow = (on: boolean) => { setFollowNow(on); store(FOLLOW, on ? "1" : "0"); };
  const [names, setNamesNow] = useState(savedNames);
  const setNames = (w: number) => { setNamesNow(w); store(NAMES.key, String(w)); };
  const namesRef = useRef(names);
  namesRef.current = names;
  const [menu, setMenu] = useState<{ x: number; y: number; label: string; items: MenuItem[] } | null>(null);
  const [view, setView] = useState({ left: 0, width: 800 });
  const drag = useRef<Drag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const jumps = useRef(playhead.jumps);
  const anchor = useRef<{ ms: number; px: number } | null>(null);
  const pps = zoom; // pixels per second
  const width = Math.max(1, (lengthMs / 1000) * pps);
  const x = (ms: number) => (ms / 1000) * pps;
  // Whole milliseconds: the desktop app takes nothing else (Jakub, 20 Dec: project_recut refused 228983.35).
  const msAt = (clientX: number, el: Element) => Math.round(Math.max(0, Math.min(lengthMs, ((clientX - el.getBoundingClientRect().left) / pps) * 1000)));
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * pps >= 70) ?? 600;
  // Only what is in view is drawn: a long video has thousands of lines (B33). Before it's measured, everything is.
  const fromMs = view.width ? ((view.left - BEYOND_PX) / pps) * 1000 : 0;
  const toMs = view.width ? ((view.left + view.width + BEYOND_PX) / pps) * 1000 : lengthMs;
  const ticks: number[] = [];
  for (let s = Math.max(0, Math.floor(fromMs / 1000 / step)) * step; s * 1000 <= Math.min(lengthMs, toMs); s += step) ticks.push(s);

  // One voice track per character (Jakub, 20 Dec 21:44: "each person should be assigned a voice track"): their
  // lines' original takes, by the character each line has now.
  const tracks = useMemo(() => voiceTracks(voices, script.lines, lengthMs), [voices, script.lines, lengthMs]);
  const lanes: Lane[] = [
    ...script.characters.map((c) => ({ id: c.id, name: c.name, colour: c.colour })),
    { id: null, name: t("common.unassigned"), colour: "var(--grey)" },
  ];

  // Ctrl + wheel zooms around the pointer (a native listener, so the page doesn't zoom instead).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      // Not during a drag: what is dragged would leave the pointer (B46).
      if (drag.current || picking.current !== null || scrub.current) return;
      const px = e.clientX - el.getBoundingClientRect().left;
      setZoom((z) => {
        const next = Math.max(ZOOM.min, Math.min(ZOOM.max, Math.round(z * (e.deltaY < 0 ? 1.25 : 0.8))));
        anchor.current = { ms: ((el.scrollLeft + px - namesRef.current) / z) * 1000, px };
        return next;
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  /** The slider keeps the middle of the view where it is (B15). */
  const zoomTo = (next: number) => {
    const el = scroller.current;
    if (el) {
      const px = names + (el.clientWidth - names) / 2;
      anchor.current = { ms: ((el.scrollLeft + px - names) / zoom) * 1000, px };
    }
    setZoom(next);
  };
  useLayoutEffect(() => {
    const el = scroller.current, a = anchor.current;
    if (el && a) { el.scrollLeft = Math.max(0, names + (a.ms / 1000) * zoom - a.px); anchor.current = null; }
    if (el) setView({ left: el.scrollLeft, width: el.clientWidth });
  }, [zoom]);
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setView({ left: el.scrollLeft, width: el.clientWidth }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The playhead stays in view: when it leaves (playing, or a picked line far away), the tracks
  // scroll so it's a quarter in (DUB-18). Not while dragging, which scrolls by itself.
  const keepInView = () => {
    const el = scroller.current;
    const jumped = playhead.jumps !== jumps.current;
    jumps.current = playhead.jumps;
    // Nor while scrubbing the ruler or picking a part, where it made the time leap (B31, DUB-214's B45).
    if (!el || drag.current || scrub.current || picking.current !== null || !el.clientWidth) return;
    // Only with Follow playhead on, or when it's put somewhere (a picked line or a seek) (DUB-63); a line that loops
    // isn't that (DUB-214, B31).
    if (!follow && !jumped) return;
    const at = names + x(playhead.ms);
    if (at < el.scrollLeft + names || at > el.scrollLeft + el.clientWidth - 24) {
      el.scrollLeft = Math.max(0, at - names - (el.clientWidth - names) / 4);
      setView({ left: el.scrollLeft, width: el.clientWidth });
    }
  };
  const keepRef = useRef(keepInView);
  keepRef.current = keepInView;
  // Ticking Follow playhead goes to it at once, also with the video paused (DUB-109).
  useEffect(() => { if (follow) keepRef.current(); }, [follow]);
  useEffect(() => playhead.subscribe(() => keepRef.current()), [playhead]);

  // The picked line's track stays in view too (Jakub, 19 Dec), clear of the ruler, which stays on top.
  const line = script.lines.find((l) => l.id === selected);
  const laneAt = line ? lanes.findIndex((l) => l.id === line.character) : -1;
  useEffect(() => {
    const el = scroller.current;
    const track = el?.querySelector(`[data-lane-at="${laneAt}"]`);
    if (!el || !track || drag.current) return;
    const box = el.getBoundingClientRect(), r = track.getBoundingClientRect();
    const ruler = el.querySelector<HTMLElement>(".tl-ruler")?.offsetHeight ?? 0;
    const over = r.top - box.top - ruler, under = r.bottom - box.top - el.clientHeight;
    if (over < 0) el.scrollTop += over;
    else if (under > 0) el.scrollTop += under;
  }, [selected, laneAt]);

  const down = (e: React.PointerEvent<HTMLButtonElement>, l: Line, lane: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (act.tick && (e.ctrlKey || e.metaKey || e.shiftKey)) return act.tick(l, !e.ctrlKey && !e.metaKey);
    setTop(l.id);
    const r = e.currentTarget.getBoundingClientRect();
    const at = e.clientX - r.left;
    const edge = Math.min(6, r.width / 3);
    const mode = at <= edge ? "in" : at >= r.width - edge ? "out" : "move";
    e.currentTarget.setPointerCapture?.(e.pointerId);
    holdCursor(mode === "move" ? "move" : "ew-resize");
    const sc = scroller.current;
    const track = e.currentTarget.closest("[data-lane-at]")?.getBoundingClientRect();
    const inLane = Math.max(0, Math.min(LANE - 1, e.clientY - (track?.top ?? e.clientY)));
    drag.current = { id: l.id, mode, x: e.clientX, y: e.clientY, sx: sc?.scrollLeft ?? 0, sy: sc?.scrollTop ?? 0, last: { clientX: e.clientX, clientY: e.clientY }, line: l, lane, inLane, moved: false, sideways: false, key: `drag:${l.id}:${Date.now()}` };
    // The block can move to another track (and be drawn anew) mid-drag, so the drag follows the
    // whole window and ends when the button is let go, wherever the pointer is.
    const onMove = (ev: PointerEvent) => { if (ev.buttons & 1) moveRef.current(ev); else end(); };
    const end = () => {
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      const d = drag.current;
      drag.current = null;
      if (d && !d.moved) press(d.line);
    };
    addEventListener("pointermove", onMove);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  };
  const move = (e: { clientX: number; clientY: number }) => {
    const d = drag.current;
    if (!d) return;
    // The timeline may scroll under the pointer mid-drag (wheel or scroll bar): the block follows.
    d.last = { clientX: e.clientX, clientY: e.clientY };
    const sc = scroller.current;
    const dx = e.clientX - d.x + ((sc?.scrollLeft ?? d.sx) - d.sx), dy = e.clientY - d.y + ((sc?.scrollTop ?? d.sy) - d.sy);
    if (!d.moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
    // Dragging a line picks it, and the playhead stays (B22).
    if (!d.moved) selectRef.current(d.line, true);
    d.moved = true;
    // The track under the pointer (B21).
    const lane = Math.max(0, Math.min(lanes.length - 1, d.lane + Math.floor((d.inLane + dy) / LANE)));
    // Straight down to another track, where a hand slips sideways a little, the time stays (B20).
    if (Math.abs(dx) >= (lane === d.lane ? 3 : SNAP_PX)) d.sideways = true;
    const dms = (dx / pps) * 1000;
    const within = (SNAP_PX / pps) * 1000;
    act.change((s) => {
      const sn = (ms: number) => (snapOn ? snap(s, ms, d.id, playhead.ms, within) : ms);
      if (d.mode === "in") return setIn(s, d.id, sn(d.line.startMs + dms));
      if (d.mode === "out") return setOut(s, d.id, sn(d.line.endMs + dms), lengthMs);
      const to = d.line.startMs + dms;
      const start = !d.sideways ? d.line.startMs : snapOn ? snapMove(s, d.line, to, playhead.ms, within) : to;
      return updateLine(moveLine(s, d.id, start, lengthMs), d.id, { character: lanes[lane].id });
    }, d.key);
  };
  const moveRef = useRef(move);
  moveRef.current = move;
  const selectRef = useRef(act.select);
  selectRef.current = act.select;
  /** Picks the line; the playhead goes to its start only when it isn't on the line already (Jakub, 23 Dec, DUB-106). */
  const press = (l: Line) => selectRef.current(l, l.startMs <= playhead.ms && playhead.ms < l.endMs);

  /** Inside a marked cut: bring it back. */
  const cutItems = (ms: number): MenuItem[] => {
    const inCut = cuts.findIndex(([a, b]) => a <= ms && ms <= b);
    return inCut >= 0 ? [{ label: t("timeline.undo_delete"), icon: "undo", onSelect: () => act.keepPart?.(inCut) }] : [];
  };
  /** Inside the picked part, whatever is under the pointer, only what the part and its lines can do (Jakub, 22 Dec, DUB-88). */
  const rangeMenu = (e: React.MouseEvent, ms: number): boolean => {
    if (!range || ms < range[0] || ms > range[1]) return false;
    e.preventDefault();
    e.stopPropagation();
    const ls = script.lines.filter((l) => ticked.includes(l.id));
    setMenu({
      x: e.clientX, y: e.clientY, label: t("timeline.actions"), items: [
        { label: t("timeline.delete_part", { from: clock(range[0]), to: clock(range[1]) }), icon: "delete-part", onSelect: cutRange },
        ...cutItems(ms),
        ...(ls.length ? [moveToItem(script, ls, act.moveTo), duplicateItem(ls, act.duplicate)] : []),
        ...(act.mergeSelected ? [{ label: t("timeline.merge_selected"), icon: "merge" as const, onSelect: act.mergeSelected }] : []),
        ...(ls.length ? [removeItem(ls, act.remove)] : []),
      ],
    });
    return true;
  };
  const lineMenu = (e: React.MouseEvent, l: Line) => {
    const ms = msAt(e.clientX, (e.currentTarget as HTMLElement).parentElement ?? e.currentTarget);
    if (rangeMenu(e, ms)) return;
    e.preventDefault();
    e.stopPropagation();
    act.select(l, true);
    const inside = playhead.ms - l.startMs >= 200 && l.endMs - playhead.ms >= 200;
    setMenu({
      x: e.clientX, y: e.clientY, label: t("timeline.line_actions"), items: [
        ...cutItems(ms),
        { label: t("timeline.play_line"), icon: "play", onSelect: () => act.play(l) },
        moveToItem(script, withTicked(script, l, ticked), act.moveTo),
        duplicateItem(withTicked(script, l, ticked), act.duplicate),
        { label: t("timeline.split"), icon: "split", onSelect: () => act.split(l), disabled: !inside },
        act.mergeSelected
          ? { label: t("timeline.merge_selected"), icon: "merge", onSelect: act.mergeSelected }
          : { label: t("timeline.merge_next"), icon: "merge", onSelect: () => act.mergeNext(l), disabled: !nextOfCharacter(script, l) },
        removeItem(withTicked(script, l, ticked), act.remove),
      ],
    });
  };
  const laneMenu = (e: React.MouseEvent, lane: Lane, ms = msAt(e.clientX, e.currentTarget)) => {
    if (rangeMenu(e, ms)) return;
    e.preventDefault();
    setMenu({
      x: e.clientX, y: e.clientY, label: t("timeline.actions"), items: [
        ...cutItems(ms),
        { label: lane.id ? t("timeline.add_here_for", { name: lane.name }) : t("timeline.add_here"), icon: "plus", onSelect: () => act.addAt(lane.id, ms), disabled: lengthMs < 200 },
      ],
    });
  };
  // From the … button: under it. From a right-click on the cell: where you clicked (Jakub, 17 Dec 13:02).
  const characterMenu = (e: React.MouseEvent, c: Character, at?: { x: number; y: number }) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({
      x: at?.x ?? r.left, y: at?.y ?? r.bottom + 4, label: t("common.actions_for", { name: c.name }), items: [
        { label: t("common.rename"), icon: "rename", onSelect: () => act.renameCharacter(c) },
        { label: t("timeline.change_colour"), icon: "colour", onSelect: () => act.pickColour(c) },
        ...mergeItem(script, c, tickedCharacters.length, act.mergeSelectedCharacters, act.mergeCharacter),
      ],
    });
  };

  const cutRange = () => {
    if (!range || !act.cutOut) return;
    act.cutOut(range);
    dropRange();
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((!range && pickedCut === null) || isCovered() || isTyping(e.target)) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); if (pickedCut !== null) bringBack(); else cutRange(); }
      if (e.key === "Escape") { dropRange(); setPickedCut(null); }
    };
    // Before the editor's own keys (capture), so Delete takes the part and not the selected line too (DUB-88).
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  });
  // Anywhere else on the tracks (the space around a lane's track, the ruler): the menu of the lane
  // under the pointer, or Undo delete on a deleted part (Jakub, 16 Dec: no menus but ours).
  const tracksMenu = (e: React.MouseEvent) => {
    if (e.isDefaultPrevented()) return;
    e.preventDefault();
    const origin = (e.currentTarget as HTMLElement).querySelector("[data-original]");
    if (!origin || e.clientX < origin.getBoundingClientRect().left) return;
    const ms = msAt(e.clientX, origin);
    // By place, not name: a character may be called "Unassigned" or "Original" (B27).
    const at = (e.target as Element).closest("[data-lane-at]")?.getAttribute("data-lane-at");
    const lane = at == null ? undefined : lanes[Number(at)];
    if (lane) return laneMenu(e, lane, ms);
    if (rangeMenu(e, ms)) return;
    const items = cutItems(ms);
    if (items.length) setMenu({ x: e.clientX, y: e.clientY, label: t("timeline.actions"), items });
  };
  // A click on a part marked to cut leaves the playhead where it is (Jakub, 16 Dec).
  const seekOutside = (ms: number) => { if (!cuts.some(([a, b]) => a <= ms && ms <= b)) act.seek(ms); };
  const originalMenu = (e: React.MouseEvent) => {
    const ms = msAt(e.clientX, e.currentTarget);
    if (rangeMenu(e, ms)) return;
    e.preventDefault();
    setMenu({
      x: e.clientX, y: e.clientY, label: t("timeline.video"), items: [
        ...cutItems(ms),
        { label: t("timeline.delete_before"), icon: "delete-start", onSelect: () => act.cutOut?.([0, ms]), disabled: ms < 1000 },
        { label: t("timeline.delete_after"), icon: "delete-end", onSelect: () => act.cutOut?.([ms, lengthMs]), disabled: lengthMs - ms < 1000 },
      ],
    });
  };

  // Dragging across any track picks a part of the video, not only on Original (Jakub, 22 Dec, DUB-84).
  const pickPart = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      dragged.current = false;
      if (e.button !== 0 || !act.cutOut) return;
      const ms = msAt(e.clientX, e.currentTarget);
      // On a marked cut: pick it (to bring it back) instead of starting a new part.
      const inCut = cuts.findIndex(([a, b]) => a <= ms && ms <= b);
      setPickedCut(inCut >= 0 ? inCut : null);
      tickedBefore.current = range ? [] : ticked;
      dropRange();
      if (inCut >= 0) return;
      picking.current = ms;
      picked.current = null;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      holdCursor("text");
      act.seek(ms);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (picking.current === null) return;
      const ms = msAt(e.clientX, e.currentTarget), a = picking.current;
      if (Math.abs(x(ms) - x(a)) < 3) return;
      dragged.current = true;
      const part: [number, number] = [Math.min(a, ms), Math.max(a, ms)];
      const long = part[1] - part[0] >= PART_MIN_MS, was = picked.current;
      picked.current = part;
      setRange(part);
      if (long) act.pickLines(inRange(part).map((l) => l.id));
      // Dragged back to next to nothing: the lines ticked before are ticked again.
      else if (was && was[1] - was[0] >= PART_MIN_MS) act.pickLines(tickedBefore.current);
    },
    onPointerUp: () => {
      const part = picked.current;
      if (picking.current !== null && part && part[1] - part[0] < PART_MIN_MS) setRange(null);
      picking.current = null;
    },
  };

  // Scrubbing: press on the ruler and drag.
  const scrub = useRef(false);

  return (
    <section aria-label={t("timeline.title")} className="timeline">
      <div className="tl-bar">
        <h2 className="h2">{t("timeline.title")}</h2>
        {act.cutOut && pickedCut !== null && cuts[pickedCut] && (
          <button type="button" className="tb" onClick={bringBack} title={t("timeline.keep_part")}
            aria-label={t("timeline.undo_delete_part", { from: clock(cuts[pickedCut][0]), to: clock(cuts[pickedCut][1]) })}>
            <Icon name="undo" />{t("timeline.undo_delete_part", { from: clock(cuts[pickedCut][0]), to: clock(cuts[pickedCut][1]) })}
          </button>
        )}
        {act.cutOut && pickedCut === null && (
          <button type="button" className="tb" disabled={!range} onClick={cutRange}
            title={range ? t("timeline.mark") : t("timeline.drag")}>
            <Icon name="delete-part" />{range ? t("timeline.delete_part_short", { from: clock(range[0]), to: clock(range[1]) }) : t("common.delete")}
          </button>
        )}
        <span className="grow" />
        <label className="check">
          <input type="checkbox" checked={snapOn} onChange={(e) => setSnapOn(e.target.checked)} />{t("timeline.snap")}
        </label>
        <label className="check" title={t("timeline.follow_hint")}>
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />{t("timeline.follow")}
        </label>
        <label htmlFor="tl-zoom">{t("timeline.zoom")}</label>
        <Slider id="tl-zoom" min={ZOOM.min} max={ZOOM.max} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} style={{ width: 120, marginLeft: -8 }}
          title={t("timeline.zoom_hint", { key: modName() })} />
      </div>
      <div className="tl-scroll" ref={scroller} tabIndex={0} aria-label={t("timeline.tracks")} onScroll={(e) => { setView({ left: e.currentTarget.scrollLeft, width: e.currentTarget.clientWidth }); if (drag.current) moveRef.current(drag.current.last); }}>
        <div data-tracks style={{ position: "relative", width: names + width + PAD, paddingBottom: 6, ["--names" as string]: `${names}px` }} onContextMenu={tracksMenu}
          // A press anywhere but on a track lets go of a picked deleted part (B6).
          onPointerDown={(e) => { if (!(e.target as Element).closest("[data-original], [data-track]")) setPickedCut(null); }}>
          <div className="tl-ruler">
            <span className="tl-label" />
            <div className="mono" data-ruler style={{ position: "relative", width, cursor: "ew-resize", touchAction: "none" }}
              // Only the main button scrubs; a right-click just opens the menu (B26).
              onPointerDown={(e) => { if (e.button !== 0) return; scrub.current = true; holdCursor("ew-resize"); e.currentTarget.setPointerCapture?.(e.pointerId); seekOutside(msAt(e.clientX, e.currentTarget)); }}
              onPointerMove={(e) => { if (scrub.current) seekOutside(msAt(e.clientX, e.currentTarget)); }}
              onPointerUp={() => { scrub.current = false; }}
              onClick={(e) => seekOutside(msAt(e.clientX, e.currentTarget))}>
              {ticks.map((s) => <span key={s} aria-hidden="true" className="tl-tick" style={{ left: x(s * 1000) }}>{clock(s * 1000).replace(/\.0$/, "")}</span>)}
            </div>
          </div>
          <div className="tl-lane" data-lane={t("timeline.original")}>
            <span className="tl-label" style={{ color: "var(--muted)" }}>{t("timeline.original")}</span>
            <div data-original style={{ position: "relative", width, cursor: act.cutOut ? "text" : undefined, touchAction: "none" }}
              title={act.cutOut ? t("timeline.drag_original") : undefined}
              {...pickPart}
              onContextMenu={originalMenu}>
              <Wave data={waveform} pps={pps} view={view} width={width} names={names} />
            </div>
          </div>
          {lanes.map((lane, li) => {
            const c = script.characters.find((x) => x.id === lane.id);
            return (
              <div key={lane.id ?? "none"} className="tl-lane" data-lane={lane.name} data-lane-at={li}>
                <span className="tl-label who" style={{ ["--who" as string]: lane.colour }}
                  onContextMenu={c ? (e) => { e.preventDefault(); characterMenu(e, c, { x: e.clientX, y: e.clientY }); } : undefined}>
                  {c && <span aria-hidden="true" className="menu-swatch" style={{ background: lane.colour }} />}
                  <span className="b cut grow" onPointerEnter={(e) => { const el = e.currentTarget; el.title = el.scrollWidth > el.clientWidth ? lane.name : ""; }}>{lane.name}</span>
                  {c && onSolo && (
                    <button type="button" className="tp tl-hear" aria-pressed={solo.includes(c.id)} disabled={!onSolo.can}
                      aria-label={t("timeline.solo", { name: c.name })} title={onSolo.can ? t("timeline.solo_hint", { name: c.name }) : t("timeline.solo_no_voices")}
                      onClick={() => onSolo.toggle(c)}>
                      <Icon name="solo" />
                    </button>
                  )}
                  {c && (
                    <button type="button" className="tp tl-more" aria-haspopup="menu" aria-label={t("common.actions_for", { name: c.name })} onClick={(e) => characterMenu(e, c)}>
                      <Icon name="more" />
                    </button>
                  )}
                </span>
                <div data-track style={{ position: "relative", width, height: 26, cursor: act.cutOut ? "text" : undefined, touchAction: "none" }}
                  {...pickPart}
                  onClick={(e) => { if (!dragged.current) seekOutside(msAt(e.clientX, e.currentTarget)); }}
                  onDoubleClick={(e) => act.addAt(lane.id, msAt(e.clientX, e.currentTarget))}
                  onContextMenu={(e) => laneMenu(e, lane)}>
                  {tracks.get(lane.id ?? "") && <Wave data={tracks.get(lane.id ?? "")!} pps={pps} view={view} width={width} names={names} track={lane.name} colour={lane.colour} />}
                  {script.lines.filter((l) => l.character === lane.id && ((l.endMs > fromMs && l.startMs < toMs) || l.id === selected)).map((l) => (
                    <button key={l.id} type="button" className="tl-block" aria-pressed={l.id === selected} data-ticked={ticked.includes(l.id) || undefined} data-hidden={hides?.(l) || undefined}
                      data-outline={(!hides?.(l) && (ticked.length ? ticked.includes(l.id) : l.id === selected)) || undefined}
                      // The picked or last pressed line is drawn over one it overlaps, so its edges can be grabbed (B24).
                      data-top={l.id === selected || l.id === top || undefined}
                      aria-label={l.text ? t("timeline.line_at_text", { at: clock(l.startMs), text: l.text }) : t("timeline.line_at", { at: clock(l.startMs) })}
                      style={{ left: x(l.startMs), width: Math.max(4, x(l.endMs - l.startMs)), ["--c" as string]: lane.colour }}
                      // Enter (a click with no pointer) picks it (B28).
                      onClick={(e) => { e.stopPropagation(); if (e.detail === 0) press(l); }} onDoubleClick={(e) => e.stopPropagation()}
                      onContextMenu={(e) => lineMenu(e, l)}
                      onPointerDown={(e) => down(e, l, li)}>
                      <span className="tl-text">{l.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {cuts.map(([a, b], i) => (
            <span key={`cut${i}`} className="tl-cut" data-cut={i} data-picked={pickedCut === i || undefined} style={{ left: names + x(a), width: Math.max(2, x(b - a)) }}
              title={t("timeline.cut_hint", { from: clock(a), to: clock(b) })} />
          ))}
          {range && <span className="tl-range" data-range style={{ left: names + x(range[0]), width: Math.max(2, x(range[1] - range[0])) }} />}
          <Head playhead={playhead} pps={pps} names={names} />
          <div className="tl-edge">
            <span />
            <Splitter label={t("timeline.resize_names")} axis="x" value={names} min={NAMES.min} max={NAMES.max} onChange={setNames} />
          </div>
        </div>
      </div>
      {menu && <Menu label={menu.label} at={menu} items={menu.items} onClose={() => setMenu(null)} />}
    </section>
  );
}

function Head({ playhead, pps, names }: { playhead: Playhead; pps: number; names: number }) {
  const left = usePlayhead(playhead, (ms) => names + (ms / 1000) * pps);
  return <span aria-hidden="true" data-playhead className="tl-head" style={{ left }} />;
}

const TRACK = 28;

/**
 * The original sound as bars like dubbing's (Jakub, 17 Dec 12:18): 3px wide, 1px apart, resting at 2px. Each
 * bar is its time's loudest moment. Bars sit at fixed places on the timeline, so scrolling doesn't shimmer.
 * `from` and `shown` are the part in view, in timeline px; the bars' x is from `from`.
 */
export function waveBars(data: Uint8Array, pps: number, from: number, shown: number) {
  const perPx = WAVE_PER_SECOND / pps;
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let at = Math.ceil(from / STEP) * STEP; at < from + shown; at += STEP) {
    const a = Math.floor(at * perPx), b = Math.max(a + 1, Math.floor((at + STEP) * perPx));
    let peak = 0;
    for (let i = a; i < b && i < data.length; i++) peak = Math.max(peak, data[i]);
    const h = 2 + (peak / 255) * (TRACK - 4);
    out.push({ x: at - from, y: (TRACK - h) / 2, w: BAR, h });
  }
  return out;
}

/**
 * Each character's voice track (DUB-57): the loudness of all their lines' original takes, 50 bytes a second across
 * the video, by the character each line has now (so merged characters' voices are one track). Unassigned lines
 * are under "".
 */
export function voiceTracks(voices: OriginalVoice[], lines: Line[], lengthMs: number): Map<string, Uint8Array> {
  const now = new Map(lines.map((l) => [l.id, l.character ?? ""]));
  const size = Math.ceil((lengthMs / 1000) * WAVE_PER_SECOND);
  const out = new Map<string, Uint8Array>();
  for (const v of voices) {
    const who = now.get(v.line) ?? v.character;
    let track = out.get(who);
    if (!track) out.set(who, (track = new Uint8Array(size)));
    const at = Math.round((v.fromMs / 1000) * WAVE_PER_SECOND);
    for (let i = 0; i < v.wave.length && at + i < size; i++) track[at + i] = Math.max(track[at + i], v.wave[i]);
  }
  return out;
}

/** The original sound's loudness, drawn only for the part in view (a long video is wider than a canvas can be). */
function Wave({ data, pps, view, width, names, track, colour }: { data: Uint8Array | null; pps: number; view: { left: number; width: number }; width: number; names: number; track?: string; colour?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = Math.max(0, Math.min(width, view.width - names));
  const from = Math.max(0, Math.min(width - shown, view.left));
  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !data?.length) return;
    let g: CanvasRenderingContext2D | null = null;
    try { g = cv.getContext("2d"); } catch { /* no canvas (tests) */ }
    if (!g) return;
    const dpr = devicePixelRatio || 1;
    cv.width = Math.max(1, Math.round(shown * dpr));
    cv.height = Math.round(28 * dpr);
    g.scale(dpr, dpr);
    g.clearRect(0, 0, shown, 28);
    g.fillStyle = getComputedStyle(cv).color;
    g.globalAlpha = 0.9;
    for (const r of waveBars(data, pps, from, shown)) g.fillRect(r.x, r.y, r.w, r.h);
  }, [data, pps, from, shown, colour]);
  return (
    <div className={track === undefined ? undefined : "tl-voice"} data-voice-track={track} style={{ color: colour, position: track === undefined ? "relative" : "absolute", width, height: track === undefined ? 28 : "100%" }} aria-hidden="true">
      <canvas ref={canvas} data-wave={data ? data.length : undefined} className="tl-wave" style={{ left: from, width: shown, height: track === undefined ? 28 : "100%" }} />
    </div>
  );
}
