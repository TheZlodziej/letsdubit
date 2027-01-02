// H6 Export (DUB-13): what to include, how loud the original voices stay, where it goes.
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Field, FieldButton } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { Slider } from "../../components/Slider";
import { SavedTo, StatusBar, errors, message, type Message } from "../../components/StatusBar";
import { work, type GameExport, type Part } from "./useExport";
import { DialogProgress } from "../../components/Dialog";
import { VideoPlayer } from "../../components/VideoPlayer";
import { CastTakes } from "../../components/CastTakes";
import { useEffect, useState } from "react";
import { ModelsDownload } from "../speech/ModelsDownload";
import type { ExportInfo, ExportPort, PickerPort, Role, SpeechPort } from "../../ports";
import { size } from "../projects/format";
import { t, reason } from "../../language";

/** The slider goes this far down; one more step mutes. */
const MAX_DUCK = 40;
const PARTS: [Part, string][] = [["video", "common.dubbed_video"], ["subtitles", "export.subtitles"], ["voices", "export.voices"], ["original", "export.original"]];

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
  /** The game's export: the last one, and the one running. */
  game: GameExport;
  picker?: PickerPort;
  speech?: SpeechPort;
  /** The dubbed video goes to the party's players (DUB-14). */
  sharing?: boolean;
  /** Whether every player has it; null when nobody is there to get it (DUB-157). */
  arrived?: boolean | null;
  /** It couldn't be sent to them, though it began (DUB-220). */
  notSent?: boolean;
  /** Back to the lobby; asks first if nothing is exported yet (Jakub, 17 Dec 22:50). */
  onLobby?: () => void;
  /** Back to lobby ends the game, and its takes go (DUB-79). */
  endsGame?: boolean;
  /** The party's cast with its takes, for the stats at the end (DUB-36). */
  cast?: Pick<Role, "name" | "colour" | "playedBy" | "takes" | "kept">[];
  /** During a party: players can save the project (DUB-55), and the host's switch for it. */
  projectOffered?: boolean;
  offerProject?: (on: boolean) => Promise<void>;
}

export function ExportScreen({ project, exporter, game, picker, speech, sharing = false, arrived, notSent = false, onLobby, endsGame = false, cast, projectOffered = false, offerProject }: Props) {
  const [info, setInfo] = useState<ExportInfo | null>(null);
  // One slider: 0 to 40 dB down, and the far right mutes them (Jakub, 18 Dec 03:56).
  const { on, duck } = game.choice;
  // Takes the original voices away completely under the takes (Jakub, 17 Dec 12:58).
  const mute = duck > MAX_DUCK;
  // Exporting again replaces the last export, after asking (Jakub, 17 Dec 22:14).
  const [asking, setAsking] = useState(false);
  // Splitting the voices from the music needs the models (DUB-177).
  const [getting, setGetting] = useState(false);
  const [models, setModels] = useState(0);
  // Leaving before exporting asks first (Jakub, 17 Dec 22:50).
  const [leaving, setLeaving] = useState(false);
  const done = game.done?.project === project ? game.done : null;
  // The Library folder, or the one chosen for this game's last export (DUB-127).
  const folder = game.choice.folder ?? done?.folder ?? info?.folder ?? "";
  const [failed, setFailed] = useState("");
  // Packing the project for the players (DUB-55).
  const [packing, setPacking] = useState(false);

  // Read again after an export: takes that came in meanwhile are in it (DUB-119). And as each comes in (DUB-148).
  const kept = cast?.reduce((n, c) => n + (c.kept ?? 0), 0);
  const saved = done?.saved ?? null;
  useEffect(() => {
    let live = true;
    exporter.info(project).then((i) => { if (live) setInfo(i); }, (e) => live && setFailed(t("export.failed_alone", { reason: reason(e) })));
    return () => { live = false; };
  }, [exporter, project, done, kept, models]);

  // A different destination makes a new export instead.
  const last = done?.folder === folder ? saved : null;
  const total = info ? PARTS.reduce((n, [k]) => n + (on[k] ? info.sizes[k] : 0), 0) : 0;
  const none = !PARTS.some(([k]) => on[k]);
  const busy = game.running !== null;
  const now = game.running && work(game.running);
  const error = busy ? "" : failed || game.error ;

  const failedToSend = sharing && !busy && !!done && (done.sent === false || (notSent && !!done.sent));
  const sending: Message | false = failedToSend && { kind: "err", text: done.notSent ? t("export.not_sent_why", { reason: reason(done.notSent) }) : t("export.not_sent"),
    action: game.sendAgain && { label: t("export.send_again"), icon: "retry", run: game.sendAgain } };

  const offer = async (on: boolean) => {
    setFailed(""); setPacking(on);
    try { await offerProject!(on); } catch (e) { setFailed(t("export.share_failed", { reason: reason(e) })); } finally { setPacking(false); }
  };
  const change = async () => {
    const f = await picker?.folder(t("export.folder"), folder);
    if (f) game.choose({ folder: f });
  };
  const go = (replace?: string) =>
    void game.run({ id: project, name: info?.project }, { ...on, duckDb: Math.min(duck, MAX_DUCK), muteOriginal: mute, muted: [], folder, ...(replace ? { replace } : {}) });
  const start = () => { if (last) setAsking(true); else go(); };

  return (
    <>
      {/* The dubbed video on the left, the settings and the files on the right (Jakub, 17 Dec 22:14). */}
      <div className="panes">
        <main className="card export-stage" aria-label={t("common.dubbed_video")}>
          {/* The last video isn't open meanwhile: its file is being replaced. */}
          {now ? <div className="export-now"><p>{game.stopping ? t("common.stopping") : now.name}</p><DialogProgress percent={now.percent} label={now.name} /></div>
            : done?.preview ? <VideoPlayer src={done.preview} subtitles={done.subtitles ?? undefined} /> : <p>{!done ? t("export.press") : done.video ? t("export.done_alone") : t("export.no_video")}</p>}
        </main>
        <aside className="card export-side" aria-label={t("export.title")}>
          <section className="part">
            <h2 className="h2">{t("export.include")}</h2>
            {PARTS.map(([k, name]) => (
              <label key={k} className="part-row">
                <input type="checkbox" checked={on[k]} disabled={busy} onChange={(e) => game.choose({ on: { ...on, [k]: e.target.checked } })} />
                <span className="grow">{t(name)}</span>
                <span className="count">{info ? size(info.sizes[k]) : ""}</span>
              </label>
            ))}
          </section>
          {/* Mix is only the level slider: once the voices are split there's nothing to set, and no Mute per character
              (Jakub, 20 Dec 23:11: "just remvoe this"; 21 Dec 00:04: "I asked you to remove this"). Once the voices are
              split from the music nothing is turned down under the takes (DUB-56). */}
          {info && !info.split && (
            <section className="part">
              <h2 className="h2">{t("export.mix")}</h2>
              <div className="part-row">
                <label htmlFor="duck">{t("export.original_voices")}</label>
                {/* Left is the least of them, as in Record (DUB-136). */}
                <Slider id="duck" max={MAX_DUCK + 1} value={MAX_DUCK + 1 - duck} disabled={busy} onChange={(e) => game.choose({ duck: MAX_DUCK + 1 - Number(e.target.value) })} />
                <span className="count duck">{mute ? t("common.muted") : duck === 0 ? "0 dB" : `−${duck} dB`}</span>
              </div>
              <div className="part-row">
                <p className="lbl grow">{t("export.music_too")}</p>
                {speech && <button type="button" className="btn" aria-label={t("export.download_models")} disabled={busy} onClick={() => setGetting(true)}><Icon name="download" />{t("common.download")}</button>}
              </div>
            </section>
          )}
          {/* Nothing of the project leaves the host's computer unless they tick it (Jakub, 20 Dec 14:34). */}
          {offerProject && (
            <section className="part">
              <h2 className="h2">{t("export.players")}</h2>
              <label className="part-row">
                <input type="checkbox" checked={projectOffered || packing} disabled={packing} onChange={(e) => void offer(e.target.checked)} />
                <span className="grow">{t("export.share_project")}</span>
                <span className="count">{packing ? t("export.packing") : ""}</span>
              </label>
            </section>
          )}
          <section className="part">
            <h2 className="h2">{t("export.destination")}</h2>
            <Field mono lead="folder" aria-label={t("export.folder")} readOnly value={folder} title={folder}
              actions={picker && <FieldButton label={t("export.change_folder")} text={t("common.change")} disabled={busy} onClick={() => void change()} />} />
          </section>
          {cast && cast.length > 0 && <CastTakes roles={cast} />}
          {/* Files takes the room the rest leaves and is the only part that scrolls, so ticking boxes doesn't move the panel
              (Jakub, 18 Dec 03:56) and the panel never scrolls (21 Dec 00:18). */}
          <section className="part part-files">
            <div className="row"><h2 className="h2 grow">{t("export.files")}</h2><span className="count files-total">{size(total)}</span></div>
            <pre aria-label={t("export.files")}>{info ? tree(info, on) : ""}</pre>
          </section>
        </aside>
      </div>
      <StatusBar messages={error ? [...errors(error), sending] : [
        sending, sharing && !busy && done?.resending && message("work", t("export.sending")),
        done?.listed === false && !busy && message("warn", t("export.not_in_library")),
        saved !== null && !busy && message("ok", <SavedTo saved={saved} show={(p) => exporter.show(p)} />),
        !failedToSend && sharing && done?.sent && !busy && arrived != null && (arrived ? message("ok", t("export.sent")) : message("work", t("export.sending"))),
        offerProject && projectOffered && message("info", t("export.share_project")),
        message("warn", none && t("export.include_first")),
        // Once it's exported, where it is matters more (DUB-217).
        !last && info && info.originalLines > 0 && message("warn", t("export.keep_original", { n: info.originalLines })),
      ]}>
        {onLobby && <button type="button" className="btn" disabled={busy} onClick={() => (saved ? onLobby() : setLeaving(true))}><Icon name="back" />{t("common.back_to_lobby")}</button>}
        {/* Stop takes Export's place while it runs, at the same size: nothing moves as it counts (Jakub, 26 Dec, DUB-174).
            One button, so the keyboard stays on it; a double-click or a held Enter doesn't press the other one too. At 100%
            the export is in its place already. Stop is red (Jakub, 26 Dec, DUB-176). Export is the primary button until a first
            export is done, also after one that was stopped or failed; then nothing more is asked of you (DUB-160). */}
        <button type="button" className={busy ? "btn danger" : last ? "btn" : "btn pri"} title={!busy && none ? t("export.include_first") : undefined}
          disabled={busy ? !game.stop || game.stopping || game.running!.percent >= 100 : none || !info}
          onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }}
          onClick={(e) => { if (e.detail > 1) return; if (busy) game.stop?.(); else start(); }}>
          <span className="same-size">
            <span style={{ visibility: busy ? "hidden" : undefined }} aria-hidden={busy || undefined}><Icon name="export" />{t("export.go")}</span>
            <span style={{ visibility: busy ? undefined : "hidden" }} aria-hidden={!busy || undefined}><Icon name="stop" />{t("common.stop")}</span>
          </span>
        </button>
      </StatusBar>
      {getting && speech && <ModelsDownload speech={speech} what={t("export.split_needs")} onCancel={() => setGetting(false)} onReady={() => { setGetting(false); setModels((n) => n + 1); }} />}
      {leaving && onLobby && (
        <ConfirmDialog kind={endsGame ? "warn" : "ask"} title={t("export.leave")} yes={t("common.back_to_lobby")} no={t("common.cancel")} onNo={() => setLeaving(false)} onYes={() => { setLeaving(false); onLobby(); }}>
          {t("export.not_exported")}{endsGame && ` ${t("export.takes_lost")}`}
        </ConfirmDialog>
      )}
      {asking && last && (
        <ConfirmDialog kind="ask" title={t("export.again")} yes={t("export.again_yes")} no={t("common.cancel")} onNo={() => setAsking(false)}
          onYes={() => { setAsking(false); go(last); }}>
          {t("export.replaces")}
        </ConfirmDialog>
      )}
    </>
  );
}
