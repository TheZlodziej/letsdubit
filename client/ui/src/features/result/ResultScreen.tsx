// P5 Watch the result (DUB-14): the dubbed video, downloads, and who played whom.
import { Icon } from "../../components/Icon";
import { SavedTo, StatusBar, errors, message } from "../../components/StatusBar";
import { VideoPlayer } from "../../components/VideoPlayer";
import { CastTakes } from "../../components/CastTakes";
import { SavedDialog } from "../../components/SavedDialog";
import { useEffect, useState } from "react";
import type { NotKept, PlayerPort, PlayerView, ResultFiles, Saved } from "../../ports";
import { isLive } from "../player/usePlayer";
import { size } from "../export/ExportScreen";

interface Props {
  view: PlayerView;
  player: PlayerPort;
  onLobby: () => void;
}

/** Download works once in the app (Jakub, 22 Dec): then it's off and says Downloaded, until the host makes a new one
 *  (DUB-89). In a browser it stays on: the player may have refused or cancelled the download (DUB-120). */
function Download({ title, note, text = "Download", done = false, disabled = false, off = false, onClick }: {
  title: string; note: string; text?: string; done?: boolean; disabled?: boolean;
  /** Nothing to download yet, or not allowed. */
  off?: boolean;
  onClick?: () => void;
}) {
  return (
    <div className={off ? "result-dl off" : "result-dl"}>
      <span className="col"><span className="b cut" title={title}>{title}</span><span className="lbl mono">{note}</span></span>
      <button type="button" className="btn" aria-label={`${done ? "Downloaded" : "Download"} ${title}`} disabled={off || done || disabled} onClick={onClick}>
        <Icon name={done ? "check" : "download"} />{done ? "Downloaded" : text}</button>
    </div>
  );
}

/** Why what the host sent couldn't be kept on this computer (DUB-157). */
const NOT_KEPT: Record<NotKept, string> = { disk_full: "Your disk is full", other: "Couldn’t save it" };

const percent = ({ got, of }: { got: number; of: number }) => `Getting ${of ? Math.floor((got * 100) / of) : 0}%`;

export function ResultScreen({ view, player, onLobby }: Props) {
  const got = view.result;
  // All in, but not kept yet: Download tries again.
  const notKept = view.resultNotKept ?? null;
  const whole = !!got && got.of > 0 && got.got >= got.of && !notKept;
  const [files, setFiles] = useState<ResultFiles | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  // The desktop app says which tab lists what it saved, in a dialog (DUB-66); a browser's own download says it.
  const [told, setTold] = useState<(Saved & { tab: string }) | null>(null);
  const [error, setError] = useState("");

  // Taken back while the host exports again (DUB-89).
  const gone = !got;
  useEffect(() => { if (gone) { setFiles(null); setSaved(null); } }, [gone]);
  useEffect(() => {
    if (!whole) return;
    let live = true;
    player.result?.().then((f) => live && setFiles(f), () => {});
    return () => { live = false; };
  }, [whole, player]);

  // While it saves, so a second click doesn't save it twice (DUB-89).
  const [saving, setSaving] = useState(false);
  const save = async (what: () => Promise<Saved>) => {
    setError(""); setSaved(null); setSaving(true);
    try {
      const s = await what();
      setSaved(s);
      if (s.tab) setTold({ ...s, tab: s.tab });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setSaving(false); }
  };

  // The party's project, when the host lets players save it (DUB-55): Download asks for it, and it's saved once it's in.
  // Once the party ended the host can't send it any more (DUB-115).
  const offer = view.projectFile && (view.projectFile.saved || isLive(view.status)) ? view.projectFile : null;
  const [asked, setAsked] = useState(false);
  useEffect(() => { if (!offer) setAsked(false); }, [offer]);
  useEffect(() => {
    if (!asked || !offer?.saved) return;
    setAsked(false);
    void save(() => player.saveProject!());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, offer?.saved]);
  useEffect(() => { if (offer?.notKept) setAsked(false); }, [offer?.notKept]);
  const getProject = () => {
    if (offer?.saved) { void save(() => player.saveProject!()); return; }
    setAsked(true);
    player.wantProject!().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  };
  const getting = offer?.getting ?? null;
  // Once there is room it goes on to what Download does.
  const [again, setAgain] = useState(false);
  useEffect(() => {
    if (!again || !whole || !files) return;
    setAgain(false);
    void save(() => player.saveResult!());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [again, whole, files]);
  const keepAgain = () => { setAgain(true); void player.keepResult!(); };
  const wrong = error || (notKept && NOT_KEPT[notKept]) || (offer?.notKept && NOT_KEPT[offer.notKept]);

  return (
    <>
      <div className="panes">
        <main className="card export-stage" aria-label="Dubbed video">
          {files?.video
            ? <VideoPlayer src={files.video} subtitles={files.subtitles} />
            : files ? <p>Exported without a video</p>
            : <p>{notKept ? "The dubbed video couldn’t be saved" : got && got.of > 0 ? `Getting the dubbed video ${Math.floor((got.got * 100) / got.of)}%` : "Waiting for the host to export"}</p>}
        </main>
        <aside className="card export-side" aria-label="Download">
          <section className="part">
          <h2 className="h2">Download</h2>
          {/* The host's whole export, zipped (Jakub, 17 Dec 22:14), with a real button (21:26). Both rows are there from the
              start, off until there is something to download (Jakub, 24 Dec, DUB-120). */}
          {files
            ? <Download title={files.zip.name} note={`ZIP, ${size(files.zip.size)}`} done={whole && !!view.downloaded} disabled={!player.saveResult || !whole || saving} onClick={() => void save(() => player.saveResult!())} />
            : notKept && player.keepResult ? <Download title="Dubbed video" note="Not saved" onClick={keepAgain} />
            : <Download title="Dubbed video" note={got ? "On its way" : "Waiting for the host"} off text={got ? percent(got) : undefined} />}
          {player.wantProject && player.saveProject && (offer
            ? <Download title={offer.name} note={`Project file, ${size(offer.size)}`} done={!!offer.downloaded} disabled={!!getting || saving} onClick={getProject} text={getting ? percent(getting) : undefined} />
            : <Download title="Project" note={isLive(view.status) ? "Not allowed by the host" : "The party ended"} off />)}
          </section>
          <CastTakes roles={view.played?.length ? view.played : view.roles ?? []} />
        </aside>
      </div>
      <StatusBar messages={wrong ? errors(wrong) : [
        saved?.tab ? message("ok", <SavedTo saved={saved.path} show={player.showFile && ((p) => player.showFile!(p))} />) : whole && message("ok", "Finished"),
      ]}>
        <button type="button" className="btn" onClick={onLobby}><Icon name="back" />Back to lobby</button>
      </StatusBar>
      {told && <SavedDialog saved={told} onClose={() => setTold(null)} />}
    </>
  );
}
