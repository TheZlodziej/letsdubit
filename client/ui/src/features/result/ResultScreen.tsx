// P5 Watch the result (DUB-14): the dubbed video, downloads, and who played whom.
import { Icon } from "../../components/Icon";
import { SavedTo, StatusBar, errors, message } from "../../components/StatusBar";
import { VideoPlayer } from "../../components/VideoPlayer";
import { CastTakes } from "../../components/CastTakes";
import { SavedDialog } from "../../components/SavedDialog";
import { useEffect, useState } from "react";
import type { PlayerPort, PlayerView, ResultFiles, Saved } from "../../ports";
import { size } from "../export/ExportScreen";

interface Props {
  view: PlayerView;
  player: PlayerPort;
  onLobby: () => void;
}

export function ResultScreen({ view, player, onLobby }: Props) {
  const got = view.result;
  const whole = !!got && got.of > 0 && got.got >= got.of;
  const [files, setFiles] = useState<ResultFiles | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  // The desktop app says which tab lists what it saved, in a dialog (DUB-66); a browser's own download says it.
  const [told, setTold] = useState<(Saved & { tab: string }) | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!whole) return;
    let live = true;
    player.result?.().then((f) => live && setFiles(f), () => {});
    return () => { live = false; };
  }, [whole, player]);

  const save = async (what: () => Promise<Saved>) => {
    setError(""); setSaved(null);
    try {
      const s = await what();
      setSaved(s);
      if (s.tab) setTold({ ...s, tab: s.tab });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  // The party's project, when the host lets players save it (DUB-55): Download asks for it, and it's saved once it's in.
  const offer = view.projectFile ?? null;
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
              <button type="button" className="btn" aria-label={`Download ${files.zip.name}`} disabled={!player.saveResult} onClick={() => void save(() => player.saveResult!())}>
                <Icon name="download" />Download</button>
            </div>
          )}
          {offer && player.wantProject && player.saveProject && (
            <div className="result-dl">
              <span className="col"><span className="b cut" title={offer.name}>{offer.name}</span>
                <span className="lbl mono">Project file, {size(offer.size)}</span></span>
              <button type="button" className="btn" aria-label={`Download ${offer.name}`} disabled={!!getting} onClick={getProject}>
                <Icon name="download" />{getting ? `Getting ${getting.of ? Math.floor((getting.got * 100) / getting.of) : 0}%` : "Download"}</button>
            </div>
          )}
          </section>
          <CastTakes roles={view.roles ?? []} />
        </aside>
      </div>
      <StatusBar messages={error ? errors(error) : [
        saved ? message("ok", <SavedTo saved={saved.path} show={player.showFile && ((p) => player.showFile!(p))} />) : whole && message("ok", "Finished"),
      ]}>
        <button type="button" className="btn" onClick={onLobby}><Icon name="back" />Back to lobby</button>
      </StatusBar>
      {told && <SavedDialog saved={told} onClose={() => setTold(null)} />}
    </>
  );
}
