// Plays all your takes back to back with the video (DUB-209).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Character, ProjectsPort, TakesPort } from "../../ports";
import { useVolume } from "../../components/useVolume";
import { reason, t } from "../../language";
import { follow, sound, stands } from "./beside";
import { TAIL_MS } from "./cue";
import { playable } from "./clipSounds";
import { levels, PARTS, toward, type Levels, type Part } from "./hearing";
import { inARow, partAt, rowLength, type RowPart } from "./takesRow";
import type { RecordProps } from "./useRecord";

export interface RowSource extends Pick<RecordProps, "clips"> {
  project: string;
  projects: Pick<ProjectsPort, "script" | "videoUrl" | "lineSounds">;
  takes: TakesPort;
}

/** As the finished video sounds: your takes in place of the voices they replace. */
const MIX = { video: 1, background: 1, voice: 0, others: 1 };

/** What one line plays with. Three take turns: the line before, whose take can end over this one, this line, and the next
 *  one, loaded ahead so it follows without a wait. The same elements all the time: Safari only plays ones a press has played. */
export interface Deck {
  /** The line that is loaded whole, and why its take can't play. */
  line: string | null;
  wrong: string;
  /** Where its sounds apart from the video begin, in the video's time; null without them. */
  partsMs: number | null;
  video: HTMLVideoElement | null;
  take: HTMLAudioElement | null;
  parts: Partial<Record<Part, HTMLAudioElement | null>>;
}
const DECKS = [0, 1, 2];
/** How long a sound takes to go down or back up, so it doesn't click. */
const FADE_MS = 50;
const media = (d: Deck) => [d.video, d.take, ...PARTS.map((p) => d.parts[p])].filter((m) => !!m);

export type TakesRow = ReturnType<typeof useTakesRow>;

export function useTakesRow({ project, projects, takes, clips }: RowSource) {
  /** null until it's read. */
  const [row, setRow] = useState<RowPart[] | null>(null);
  const [chars, setChars] = useState<Character[]>([]);
  const [whole, setWhole] = useState<string | null>(null);
  const [wrong, setWrong] = useState("");
  const [now, setNow] = useState(0);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(true);
  const volume = useVolume();
  const decks = useRef<Deck[]>(DECKS.map(() => ({ line: null, wrong: "", partsMs: null, video: null, take: null, parts: {} })));
  // Where a part's video has to be put before it plays, in the video's time; null while it plays from there.
  const put = useRef<{ part: number; ms: number } | null>(null);
  const heard = useRef<{ levels: Levels; ms: number } | null>(null);
  const blessed = useRef(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [script, all, url] = await Promise.all([projects.script(project), takes.list(project), clips ? null : projects.videoUrl(project)]);
        if (!live) return;
        setChars(script.characters);
        setWhole(url);
        setRow(inARow(script.lines, all));
      } catch (e) {
        if (live) setWrong(t("record.play_failed", { reason: reason(e) }));
      }
    })();
    return () => { live = false; };
  }, [project, projects, takes, clips]);

  const part = row?.[now] ?? null;
  const baseOf = (p: RowPart) => { const c = clips?.(p.line.id); return c ? p.line.startMs - c.leadMs : 0; };
  const deckOf = (i: number) => decks.current[i % 3];
  const quiet = () => decks.current.forEach((d) => media(d).forEach((m) => m.pause()));
  const pause = () => { quiet(); setPlaying(false); };

  /** Goes to a place in a part. Without `on` everything else falls silent. */
  const go = (i: number, ms: number, on = false) => {
    if (!on) quiet();
    put.current = { part: i, ms };
    heard.current = null;
    setNow(i);
    setAt(row![i].atMs + ms - row![i].fromMs);
  };

  const step = () => {
    const d = deckOf(now), v = d.video;
    // The next part waits for its take and its sounds.
    if (!row || !part || !v || wrong || (put.current && put.current.part !== now)) return;
    if (v.error || (d.line === part.line.id && d.wrong)) {
      pause();
      return setWrong(v.error ? t("common.cant_play") : d.wrong);
    }
    if (d.line !== part.line.id || v.readyState < HTMLMediaElement.HAVE_METADATA) return;
    const base = baseOf(part), sure = volume.muted ? 0 : volume.volume;
    if (put.current != null) {
      const to = Math.max(0, put.current.ms - base) / 1000;
      if (Math.abs(v.currentTime - to) > 0.02) v.currentTime = to;
      if (!playing) return;
      put.current = null;
      // A page that wasn't pressed yet may not play: Play is there for that.
      v.play()?.catch?.((e: unknown) => { if ((e as Error)?.name === "NotAllowedError") { put.current = { part: now, ms: base + v.currentTime * 1000 }; pause(); } });
    }
    if (!playing) return;
    const ms = v.currentTime * 1000 + base;
    const last = row[now - 1], stood = stands(v);
    // A take moved later can go on after the video's end.
    if (ms >= part.toMs || (v.ended && (!d.take || d.take.paused))) {
      const next = row[now + 1];
      v.pause();
      if (next) return go(now + 1, next.fromMs, next.fromMs === part.toMs);
      go(0, row[0].fromMs);
      return setPlaying(false);
    }
    setAt(part.atMs + Math.max(0, ms - part.fromMs));
    const want = levels(d.partsMs != null, MIX, ms >= Math.min(part.takeMs, part.line.startMs) && ms < part.line.endMs + TAIL_MS);
    const was = heard.current, set = was ? toward(was.levels, want, Math.min(1, Math.abs(ms - was.ms) / FADE_MS)) : want;
    heard.current = { levels: set, ms };
    sound(v, set.video * sure);
    for (const p of PARTS) {
      const a = d.parts[p];
      if (!a || d.partsMs == null) continue;
      sound(a, set[p] * sure);
      if (stood) a.pause(); else follow(a, ms - d.partsMs);
    }
    const say = (a: HTMLAudioElement | null, x: RowPart) => {
      if (!a) return;
      sound(a, sure);
      if (ms < x.stopMs) follow(a, ms - x.takeMs); else a.pause();
    };
    if (!stood) say(d.take, part);
    else if (!v.ended) d.take?.pause();
    // The end of the last take, said into this line.
    if (!stood && last && last.toMs === part.fromMs) {
      const before = deckOf(now - 1);
      for (const p of PARTS) before.parts[p]?.pause();
      if (before.line === last.line.id && !before.wrong) say(before.take, last);
    }
  };
  const stepRef = useRef(step);
  useLayoutEffect(() => { stepRef.current = step; });
  // A layout effect: it still has the elements when it ends, and a sound taken off the page plays on.
  useLayoutEffect(() => {
    let frame = requestAnimationFrame(function loop() { stepRef.current(); frame = requestAnimationFrame(loop); });
    const all = decks.current;
    return () => { cancelAnimationFrame(frame); all.forEach((d) => media(d).forEach((m) => m.pause())); };
  }, []);
  useEffect(() => { if (row?.length) put.current = { part: 0, ms: row[0].fromMs }; }, [row]);

  const play = () => {
    if (!part || wrong) return;
    // Safari only plays later, from a frame, what a press has already played.
    if (!blessed.current) decks.current.forEach((d) => media(d).forEach((m) => { m.play()?.catch?.(() => {}); m.pause(); }));
    blessed.current = true;
    put.current ??= { part: now, ms: part.fromMs + at - part.atMs };
    setPlaying(true);
  };
  const seek = (ms: number) => {
    if (!row?.length) return;
    const to = Math.max(0, Math.min(rowLength(row), ms)), i = partAt(row, to);
    go(i, row[i].fromMs + to - row[i].atMs);
  };
  const jump = (i: number) => { setWrong(""); go(i, row![i].fromMs); };

  return {
    row, now, part, at, long: rowLength(row ?? []), playing, volume, wrong,
    who: (p: RowPart) => chars.find((c) => c.id === p.line.character) ?? null,
    toggle: () => (playing ? pause() : play()), seek, jump,
    previous: now > 0 ? () => jump(now - 1) : undefined,
    next: row && now < row.length - 1 ? () => jump(now + 1) : undefined,
    step: () => stepRef.current(),
    decks: DECKS.map((k) => {
      const i = [now, now + 1, now - 1].find((x) => x >= 0 && x % 3 === k);
      const p = (i != null && row?.[i]) || null;
      return { deck: decks.current[k], on: i === now, part: p, src: p && (clips ? clips(p.line.id)?.url ?? null : whole) };
    }),
    /** What a line plays: its take, and the sounds apart from the video where it has them. */
    load: async (p: RowPart) => {
      const clip = clips?.(p.line.id);
      const from = clip ? fetch(clip.url).then((r) => r.arrayBuffer()) : projects.lineSounds?.(project, p.line.id, p.fromMs, p.toMs);
      let wrong = "";
      const [take, parts] = await Promise.all([
        takes.audioUrl(project, p.line.id, p.number).catch((e: unknown) => { wrong = t("record.play_failed", { reason: reason(e) }); return null; }),
        from?.then(playable).catch(() => null) ?? null,
      ]);
      // A clip's sounds begin where the clip does.
      return { take, wrong, parts, partsMs: clip ? p.line.startMs - clip.leadMs : p.fromMs };
    },
  };
}
