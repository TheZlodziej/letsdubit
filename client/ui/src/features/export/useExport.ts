// The game's export (DUB-119): kept by the app, so Result remembers it and the one that is running after you open
// another screen, until the game ends or the next one starts.
import { useCallback, useRef, useState } from "react";
import type { ExportOptions, ExportPort, ExportStep } from "../../ports";
import type { Notify } from "../notifications/NotifyContext";
import { t, reason } from "../../language";

/** An export that is done. */
export interface Done {
  project: string;
  /** What `useExport` was told is being exported: which recording of the game. */
  round: number;
  /** The folder it's in, and the one chosen for it. */
  saved: string;
  folder: string;
  /** The players are being sent it (true; `LobbyView.resultSent` says when they have it), or couldn't be (false). */
  sent: boolean | null;
  /** Why they couldn't be (DUB-220). */
  notSent?: string | null;
  /** It's being sent again. */
  resending?: boolean;
  /** The dubbed video, to watch (Jakub, 17 Dec 21:26). */
  preview: string | null;
  /** Its subtitles, when they were exported. */
  subtitles: string | null;
  /** Whether Dubbed video was included. */
  video: boolean;
  /** False when Library's list couldn't be saved: the video is there, but not in Library (DUB-222). */
  listed: boolean;
}

/** What is ticked on Result, the folder it goes to and how loud the original voices stay. */
export type Part = "video" | "subtitles" | "voices" | "original";
export interface Choice { on: Record<Part, boolean>; /** In place of the last export's, or the Library folder. */ folder: string | null; duck: number }
// The rest is ticked by hand (Jakub, 26 Dec, DUB-184).
const USUAL: Choice = { on: { video: true, subtitles: false, voices: false, original: false }, folder: null, duck: 15 };

export interface GameExport {
  /** Kept with the game, so Result has it after another page (DUB-217). */
  choice: Choice;
  choose(change: Partial<Choice>): void;
  /** How many have ended since the app opened. */
  count: number;
  /** The one running, whichever game it is of: only one runs at a time. */
  running: { /** The project's name. */ name?: string; percent: number; step: { name: Exclude<ExportStep, "mix">; percent: number } | null } | null;
  done: Done | null;
  error: string;
  /** Stop was pressed. */
  stopping: boolean;
  stop?: () => void;
  run(project: { id: string; name?: string }, options: ExportOptions): Promise<void>;
  /** Sends the players the last export again, without exporting (DUB-220). */
  sendAgain?: () => void;
  /** The export in this folder was deleted: the game has none any more (DUB-213). */
  gone(folder: string): void;
  /** The game's export from before the app was started again (DUB-216). */
  restore(project: string, saved: string): Promise<void>;
  /** The Library folder's videos were moved: each one's folder before and now. */
  movedTo(videos: [from: string, to: string][], library: [from: string, to: string]): void;
  /** Where the video that was exported to `folder` is now. */
  now(folder: string): string;
  /** The game is over, or another one starts. */
  forget(): void;
}

/** What an export says while it gets the voices ready (DUB-56). */
const STEPS: Record<Exclude<ExportStep, "mix">, string> = { split: "export.splitting", voices: "export.saving_voices" };

/** What the running export does, and how far that is. */
export const work = ({ percent, step }: NonNullable<GameExport["running"]>) =>
  (step ? { name: t(STEPS[step.name]), percent: step.percent } : { name: t("export.exporting"), percent });
export const doing = (running: NonNullable<GameExport["running"]>) => { const { name, percent } = work(running); return `${name} ${percent}%`; };

interface Around {
  exporter?: ExportPort;
  notify: Notify;
  /** Whether Result is open, so a notification only goes in the list. */
  shown: () => boolean;
  round?: number;
  /** Watches an export in Library, from its notification. */
  onWatch?: (folder: string) => void;
}

export function useExport({ exporter, notify, shown, round = 0, onWatch }: Around): GameExport {
  const [running, setRunning] = useState<GameExport["running"]>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState("");
  const [stopping, setStopping] = useState(false);
  const busy = useRef(false);
  const game = useRef(0);
  const [choice, setChoice] = useState(USUAL);
  const choose = useCallback((change: Partial<Choice>) => setChoice((c) => ({ ...c, ...change })), []);
  const [count, setCount] = useState(0);
  const forget = useCallback(() => { game.current++; setDone(null); setError(""); setChoice(USUAL); }, []);

  const moves = useRef(new Map<string, string>());
  const now = useCallback((folder: string) => { let at = folder; for (let to; (to = moves.current.get(at)) && to !== folder; ) at = to; return at; }, []);
  const movedTo: GameExport["movedTo"] = (videos, [from, to]) => {
    for (const [was, is] of videos) { moves.current.delete(is); moves.current.set(was, is); }
    setChoice((c) => (c.folder === from ? { ...c, folder: to } : c));
    if (!done) return;
    const saved = now(done.saved);
    const next = { ...done, saved, folder: done.folder === from ? to : done.folder };
    setDone(next);
    // Its old address leads nowhere.
    if (saved !== done.saved) void look(saved, done.video).then((l) => setDone((d) => (d === next ? { ...d, ...l } : d)));
  };
  /** An export's video to watch, with its subtitles. */
  const look = async (folder: string, video: boolean) => {
    const preview = video ? (await exporter!.preview?.(folder).catch(() => null)) ?? null : null;
    return { preview, subtitles: preview && ((await exporter!.subtitles?.(folder).catch(() => null)) ?? null) };
  };

  const gone = useCallback((folder: string) => setDone((d) => (d?.saved === folder ? null : d)), []);

  const latest = useRef({ round, look });
  latest.current = { round, look };
  const restore = useCallback(async (project: string, saved: string) => {
    const of = game.current;
    const seen = await latest.current.look(saved, true);
    if (of === game.current) setDone({ project, round: latest.current.round, saved, folder: saved.replace(/[\\/][^\\/]*$/, ""), sent: null, ...seen, video: !!seen.preview, listed: true });
  }, []);

  const run: GameExport["run"] = async ({ id, name }, options) => {
    if (!exporter || busy.current) return;
    busy.current = true;
    const of = game.current;
    const last = done?.project === id ? done.saved : undefined;
    setError("");
    setRunning({ name, percent: 0, step: null });
    try {
      const { folder: saved, sent, notSent, listed = true } = await exporter.run(id, last ? { ...options, last } : options, (percent) => setRunning({ name, percent, step: null }),
        (step, percent) => setRunning((r) => ({ name, percent: r?.percent ?? 0, step: step === "mix" ? null : { name: step, percent } })));
      notify({ kind: "ok", title: name ? t("export.done", { name }) : t("export.done_alone"), key: `export ${id}`, action: onWatch && options.video && listed ? { label: t("common.play"), run: () => onWatch(saved) } : undefined }, shown());
      setCount((n) => n + 1);
      const seen = await look(saved, options.video);
      if (of === game.current) setDone({ project: id, round, saved, folder: options.folder, sent, notSent, ...seen, video: options.video, listed });
    } catch (e) {
      if ((e instanceof Error ? e.message : String(e)) === "Stopped") return;
      const why = name ? t("export.failed", { name, reason: reason(e) }) : t("export.failed_alone", { reason: reason(e) });
      if (of === game.current) setError(why);
      notify({ kind: "err", title: why, key: `export ${id}`, to: "result" }, shown());
    } finally {
      busy.current = false;
      setStopping(false);
      setRunning(null);
    }
  };
  const sendAgain = exporter?.send && done && (() => {
    const of = game.current;
    const told = (change: Pick<Done, "sent" | "notSent" | "resending">) => { if (of === game.current) setDone((d) => (d?.saved === done.saved ? { ...d, ...change } : d)); };
    told({ sent: null, notSent: null, resending: true });
    exporter.send!(done.project, done.saved).then(({ sent, notSent }) => told({ sent, notSent, resending: false }), (e) => told({ sent: false, notSent: e instanceof Error ? e.message : String(e), resending: false }));
  }) || undefined;
  const stop = exporter?.stop && (() => { setStopping(true); exporter.stop!(); });
  return { running, done, error, stopping, stop, run, sendAgain, restore, forget, gone, movedTo, now, choice, choose, count };
}
