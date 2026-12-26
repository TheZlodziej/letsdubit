// The game's export (DUB-119): kept by the app, so Result remembers it and the one that is running after you open
// another screen, until the game ends or the next one starts.
import { useCallback, useRef, useState } from "react";
import type { ExportOptions, ExportPort, ExportStep } from "../../ports";
import type { Notify } from "../notifications/NotifyContext";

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
  /** The dubbed video, to watch (Jakub, 17 Dec 21:26). */
  preview: string | null;
  /** Its subtitles, when they were exported. */
  subtitles: string | null;
  /** Whether Dubbed video was included. */
  video: boolean;
}

export interface GameExport {
  /** The one running, whichever game it is of: only one runs at a time. */
  running: { percent: number; step: { name: Exclude<ExportStep, "mix">; percent: number } | null } | null;
  done: Done | null;
  error: string;
  /** Stop was pressed. */
  stopping: boolean;
  stop?: () => void;
  run(project: { id: string; name?: string }, options: ExportOptions): Promise<void>;
  /** The game is over, or another one starts. */
  forget(): void;
}

/** What an export says while it gets the voices ready (DUB-56). */
const STEPS: Record<Exclude<ExportStep, "mix">, string> = { split: "Splitting voices from music", voices: "Saving each voice" };

/** What the running export does, and how far that is. */
export const work = ({ percent, step }: NonNullable<GameExport["running"]>) =>
  (step ? { name: STEPS[step.name], percent: step.percent } : { name: "Exporting", percent });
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
  const forget = useCallback(() => { game.current++; setDone(null); setError(""); }, []);

  const run: GameExport["run"] = async ({ id, name }, options) => {
    if (!exporter || busy.current) return;
    busy.current = true;
    const of = game.current;
    const last = done?.project === id ? done.saved : undefined;
    setError("");
    setRunning({ percent: 0, step: null });
    try {
      const { folder: saved, sent } = await exporter.run(id, last ? { ...options, last } : options, (percent) => setRunning({ percent, step: null }),
        (step, percent) => setRunning((r) => ({ percent: r?.percent ?? 0, step: step === "mix" ? null : { name: step, percent } })));
      notify({ kind: "ok", title: "Exported", text: name, key: `export ${id}`, action: onWatch && options.video ? { label: "Play", run: () => onWatch(saved) } : undefined }, shown());
      const preview = options.video ? (await exporter.preview?.(saved).catch(() => null)) ?? null : null;
      const subtitles = preview && ((await exporter.subtitles?.(saved).catch(() => null)) ?? null);
      if (of === game.current) setDone({ project: id, round, saved, folder: options.folder, sent, preview, subtitles, video: options.video });
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      if (why === "Stopped") return;
      if (of === game.current) setError(why);
      notify({ kind: "err", title: "Couldn’t export", text: why, key: `export ${id}`, to: "result" }, shown());
    } finally {
      busy.current = false;
      setStopping(false);
      setRunning(null);
    }
  };
  const stop = exporter?.stop && (() => { setStopping(true); exporter.stop!(); });
  return { running, done, error, stopping, stop, run, forget };
}
