// H6 Export (DUB-13): what to include, how loud the original voices stay, where it goes.
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Field, FieldButton } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { Slider } from "../../components/Slider";
import { SavedTo, StatusBar, errors, message } from "../../components/StatusBar";
import { useNotify } from "../notifications/NotifyContext";
import { VideoPlayer } from "../../components/VideoPlayer";
import { CastTakes } from "../../components/CastTakes";
import { useEffect, useRef, useState } from "react";
import type { ExportInfo, ExportPort, ExportStep, PickerPort, Role } from "../../ports";

/** "812 MB", "28 KB", "1.2 GB" (1024-based, like the file manager). */
export function size(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  const n = i === 0 || v >= 10 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString();
  return `${n} ${units[i]}`;
}

type Part = "video" | "subtitles" | "voices" | "original";
/** The slider goes this far down; one more step mutes. */
const MAX_DUCK = 40;
/** What a first export says while it gets the voices ready (DUB-56). */
const STEPS: Record<Exclude<ExportStep, "mix">, string> = { split: "Splitting voices from music", voices: "Saving each voice" };
const PARTS: [Part, string][] = [["video", "Dubbed video"], ["subtitles", "Subtitles"], ["voices", "Voice lines"], ["original", "Original video"]];

/** The folder it will make, as a tree. */
function tree(info: ExportInfo, on: Record<Part, boolean>): string {
  const rows: string[][] = [];
  if (on.video) rows.push([`${info.project} (dubbed).mp4`]);
  if (on.original) rows.push(["original/", `${info.project}.mp4`]);
  if (on.subtitles) rows.push(["subtitles/", "dubbed.srt", "dubbed.vtt"]);
  if (on.voices && info.voices.length) rows.push(["voices/", ...info.voices.map((v) => `${v}/`)]);
  rows.push(["letsdubit.json"]);
  const out = [`${info.name}/`];
  rows.forEach(([head, ...kids], i) => {
    const last = i === rows.length - 1;
    out.push(`${last ? "└─" : "├─"} ${head}`);
    kids.forEach((k, j) => out.push(`${last ? "  " : "│"}  ${j === kids.length - 1 ? "└─" : "├─"} ${k}`));
  });
  return out.join("\n");
}

interface Props {
  project: string;
  exporter: ExportPort;
  picker?: PickerPort;
  /** The dubbed video goes to the party's players (DUB-14). */
  sharing?: boolean;
  /** Back to the lobby; asks first if nothing is exported yet (Jakub, 17 Dec 22:50). */
  onLobby?: () => void;
  /** Back to lobby ends the game, and its takes go (DUB-79). */
  endsGame?: boolean;
  /** The party's cast with its takes, for the stats at the end (DUB-36). */
  cast?: Pick<Role, "name" | "colour" | "playedBy" | "takes">[];
  /** During a party: players can save the project (DUB-55), and the host's switch for it. */
  projectOffered?: boolean;
  offerProject?: (on: boolean) => Promise<void>;
  /** Watches an export in Library, from its notification. */
  onWatch?: (folder: string) => void;
  /** The game is exported (true), or not while a new export runs or once it failed (false): closing the app asks then (DUB-114). */
  onExported?: (done: boolean) => void;
}

export function ExportScreen({ project, exporter, picker, sharing = false, onLobby, endsGame = false, cast, projectOffered = false, offerProject, onWatch, onExported }: Props) {
  const [info, setInfo] = useState<ExportInfo | null>(null);
  const [on, setOn] = useState<Record<Part, boolean>>({ video: true, subtitles: true, voices: true, original: true });
  // One slider: 0 to 40 dB down, and the far right mutes them (Jakub, 18 Dec 03:56).
  const [duck, setDuck] = useState(15);
  // Takes the original voices away completely under the takes (Jakub, 17 Dec 12:58).
  const mute = duck > MAX_DUCK;
  // The dubbed video, to watch once it's exported (Jakub, 17 Dec 21:26).
  const [preview, setPreview] = useState<string | null>(null);
  // Exporting again replaces the last export, after asking (Jakub, 17 Dec 22:14).
  const [asking, setAsking] = useState(false);
  // Leaving before exporting asks first (Jakub, 17 Dec 22:50).
  const [leaving, setLeaving] = useState(false);
  // A different destination makes a new export instead.
  const [savedIn, setSavedIn] = useState<string | null>(null);
  const [folder, setFolder] = useState("");
  const [percent, setPercent] = useState<number | null>(null);
  // What a first export does before it mixes (DUB-56).
  const [step, setStep] = useState<{ name: Exclude<ExportStep, "mix">; percent: number } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  // Packing the project for the players (DUB-55).
  const [packing, setPacking] = useState(false);

  useEffect(() => {
    let live = true;
    exporter.info(project).then((i) => { if (live) { setInfo(i); setFolder(i.folder); } }, (e) => live && setError(String(e)));
    return () => { live = false; };
  }, [exporter, project]);

  const last = saved && savedIn === folder ? saved : null;
  const total = info ? PARTS.reduce((n, [k]) => n + (on[k] ? info.sizes[k] : 0), 0) : 0;
  const none = !PARTS.some(([k]) => on[k]);
  const busy = percent !== null;
  const doing = step ? `${STEPS[step.name]} ${step.percent}%` : `Exporting ${percent}%`;

  const offer = async (on: boolean) => {
    setError(""); setPacking(on);
    try { await offerProject!(on); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setPacking(false); }
  };
  const change = async () => {
    const f = await picker?.folder("Export folder", folder);
    if (f) setFolder(f);
  };
  // An export goes on when you open another screen: a notification says how it ended.
  const notify = useNotify();
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const go = async (replace?: string) => {
    setError(""); setSaved(null); setSent(false); setPreview(null); setPercent(0); setStep(null);
    onExported?.(false);
    try {
      const made = await exporter.run(project, { ...on, duckDb: Math.min(duck, MAX_DUCK), muteOriginal: mute, muted: [], folder, ...(replace ? { replace } : {}) },
        (p) => { setStep(null); setPercent(p); }, (name, p) => setStep(name === "mix" ? null : { name, percent: p }));
      setSaved(made);
      onExported?.(true);
      setSavedIn(folder);
      setSent(sharing);
      notify({ kind: "ok", title: "Exported", text: info?.project, key: `export ${project}`, action: onWatch && on.video ? { label: "Play", run: () => onWatch(made) } : undefined }, here.current);
      // A new address each export, or the webview plays what it kept of the last one (Jakub, 17 Dec 23:54).
      const url = on.video ? (await exporter.preview?.(made)) ?? null : null;
      setPreview(url && `${url}${url.includes("?") ? "&" : "?"}v=${Date.now()}`);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      setError(why);
      notify({ kind: "err", title: "Couldn’t export", text: why, key: `export ${project}`, to: "result" }, here.current);
    } finally {
      setPercent(null);
      setStep(null);
    }
  };

  return (
    <>
      {/* The dubbed video on the left, the settings and the files on the right (Jakub, 17 Dec 22:14). */}
      <div className="panes">
        <main className="card export-stage" aria-label="Dubbed video">
          {preview ? <VideoPlayer src={preview} /> : <p>{busy ? doing : "Not exported yet"}</p>}
        </main>
        <aside className="card export-side" aria-label="Export">
          <section className="part">
            <h2 className="h2">Include</h2>
            {PARTS.map(([k, name]) => (
              <label key={k} className="part-row">
                <input type="checkbox" checked={on[k]} disabled={busy} onChange={(e) => setOn({ ...on, [k]: e.target.checked })} />
                <span className="grow">{name}</span>
                <span className="count">{info ? size(info.sizes[k]) : ""}</span>
              </label>
            ))}
          </section>
          {/* Mix is only the level slider: once the voices are split there's nothing to set, and no Mute per character
              (Jakub, 20 Dec 23:11: "just remvoe this"; 21 Dec 00:04: "I asked you to remove this"). Once the voices are
              split from the music nothing is turned down under the takes (DUB-56). */}
          {info && !info.split && (
            <section className="part">
              <h2 className="h2">Mix</h2>
              <div className="part-row">
                <label htmlFor="duck">Original voices</label>
                <Slider id="duck" max={MAX_DUCK + 1} value={duck} disabled={busy} onChange={(e) => setDuck(Number(e.target.value))} />
                <span className="count duck">{mute ? "Muted" : duck === 0 ? "0 dB" : `−${duck} dB`}</span>
              </div>
              <p className="lbl">Download the models in Settings to keep voices that talk over each other apart.</p>
            </section>
          )}
          {/* Nothing of the project leaves the host's computer unless they tick it (Jakub, 20 Dec 14:34). */}
          {offerProject && (
            <section className="part">
              <h2 className="h2">Players</h2>
              <label className="part-row">
                <input type="checkbox" checked={projectOffered || packing} disabled={packing} onChange={(e) => void offer(e.target.checked)} />
                <span className="grow">Players can save the project</span>
                <span className="count">{packing ? "Packing…" : ""}</span>
              </label>
            </section>
          )}
          <section className="part">
            <h2 className="h2">Destination</h2>
            <Field mono lead="folder" aria-label="Export folder" readOnly value={folder} title={folder}
              actions={picker && <FieldButton label="Change the export folder" text="Change" disabled={busy} onClick={() => void change()} />} />
          </section>
          {cast && cast.length > 0 && <CastTakes roles={cast} />}
          {/* Files takes the room the rest leaves and is the only part that scrolls, so ticking boxes doesn't move the panel
              (Jakub, 18 Dec 03:56) and the panel never scrolls (21 Dec 00:18). */}
          <section className="part part-files">
            <div className="row"><h2 className="h2 grow">Files</h2><span className="count files-total">{size(total)}</span></div>
            <pre aria-label="Files">{info ? tree(info, on) : ""}</pre>
          </section>
        </aside>
      </div>
      <StatusBar messages={error ? errors(error) : [
        saved !== null && message("ok", <SavedTo saved={saved} show={(p) => exporter.show(p)} />),
        saved !== null && sent && message("ok", "Sent to the players"),
        offerProject && projectOffered && message("info", "Players can save the project"),
        info && info.originalLines > 0 && message("warn", `${info.originalLines} ${info.originalLines === 1 ? "line uses" : "lines use"} the original voice`),
      ]}>
        {onLobby && <button type="button" className="btn" disabled={busy} onClick={() => (saved ? onLobby() : setLeaving(true))}><Icon name="back" />Back to lobby</button>}
        <button type="button" className="btn pri" disabled={none || busy || !info} title={none ? "Include something first" : undefined} onClick={() => (last ? setAsking(true) : void go())}>
          {busy ? doing : <><Icon name="export" />Export</>}
        </button>
      </StatusBar>
      {leaving && onLobby && (
        <ConfirmDialog kind={endsGame ? "warn" : "ask"} title="Back to the lobby?" yes="Back to lobby" no="Cancel" onNo={() => setLeaving(false)} onYes={() => { setLeaving(false); onLobby(); }}>
          This game isn't exported yet.{endsGame && " Its takes are lost."}
        </ConfirmDialog>
      )}
      {asking && last && (
        <ConfirmDialog kind="ask" title="Export again?" yes="Export again" no="Cancel" onNo={() => setAsking(false)}
          onYes={() => { setAsking(false); void go(last); }}>
          This replaces the previous export.
        </ConfirmDialog>
      )}
    </>
  );
}
