// P5 Watch the result (DUB-14): the dubbed video, downloads, and who played whom.
import { Icon } from "../../components/Icon";
import { SavedTo, StatusBar, errors, message } from "../../components/StatusBar";
import { VideoPlayer } from "../../components/VideoPlayer";
import { CastTakes } from "../../components/CastTakes";
import { SavedDialog } from "../../components/SavedDialog";
import { useEffect, useState } from "react";
import type { PlayerPort, PlayerView, ResultFiles, Saved } from "../../ports";
import { isLive } from "../player/usePlayer";
import { size } from "../export/ExportScreen";

interface Props {
  view: PlayerView;
  player: PlayerPort;
  onLobby: () => void;
}

/** Download works once in the app (Jakub, 22 Dec): then it's off and says Downloaded, until the host makes a new one
 *  (DUB-89). In a browser it stays on: the player may have refused or cancelled the download (DUB-120). */
function DownloadButton({ name, done, disabled, text = "Download", onClick }: { name: string; done: boolean; disabled: boolean; text?: string; onClick: () => void }) {
  return (
    <button type="button" className="btn" aria-label={`${done ? "Downloaded" : "Download"} ${name}`} disabled={done || disabled} onClick={onClick}>
      <Icon name={done ? "check" : "download"} />{done ? "Downloaded" : text}</button>
  );
}

export function ResultScreen({ view, player, onLobby }: Props) {
  const got = view.result;
  const whole = !!got && got.of > 0 && got.got >= got.of;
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
  const getProject = () => {
    if (offer?.saved) { void save(() => player.saveProject!()); return; }
    setAsked(true);
    player.wantProject!().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  };
  const getting = offer?.getting ?? null;

  return (
    <>
      <div className="panes">
        <main className="card export-stage" aria-label="Dubbed video">
          {files?.video
            ? <VideoPlayer src={files.video} subtitles={files.subtitles} />
            : files ? null
            : <p>{got && got.of > 0 ? `Getting the dubbed video ${Math.floor((got.got * 100) / got.of)}%` : "Waiting for the host to export"}</p>}
        </main>
        <aside className="card export-side" aria-label="Download">
          <section className="part">
          <h2 className="h2">Download</h2>
          {/* The host's whole export, zipped (Jakub, 17 Dec 22:14), with a real button (21:26). */}
          {files && (
            <div className="result-dl">
              <span className="col"><span className="b cut" title={files.zip.name}>{files.zip.name}</span>
                <span className="lbl mono">ZIP, {size(files.zip.size)}</span></span>
              <DownloadButton name={files.zip.name} done={whole && !!view.downloaded} disabled={!player.saveResult || !whole || saving} onClick={() => void save(() => player.saveResult!())} />
            </div>
          )}
          {offer && player.wantProject && player.saveProject && (
            <div className="result-dl">
              <span className="col"><span className="b cut" title={offer.name}>{offer.name}</span>
                <span className="lbl mono">Project file, {size(offer.size)}</span></span>
              <DownloadButton name={offer.name} done={!!offer.downloaded} disabled={!!getting || saving} onClick={getProject}
                text={getting ? `Getting ${getting.of ? Math.floor((getting.got * 100) / getting.of) : 0}%` : undefined} />
            </div>
          )}
          </section>
          <CastTakes roles={view.roles ?? []} />
        </aside>
      </div>
      <StatusBar messages={error ? errors(error) : [
        saved?.tab ? message("ok", <SavedTo saved={saved.path} show={player.showFile && ((p) => player.showFile!(p))} />) : whole && message("ok", "Finished"),
      ]}>
        <button type="button" className="btn" onClick={onLobby}><Icon name="back" />Back to lobby</button>
      </StatusBar>
      {told && <SavedDialog saved={told} onClose={() => setTold(null)} />}
    </>
  );
}
