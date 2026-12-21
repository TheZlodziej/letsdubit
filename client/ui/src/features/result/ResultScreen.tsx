// P5 Watch the result (DUB-14): the dubbed video, downloads, and who played whom.
import { Icon } from "../../components/Icon";
import { Notices, SavedTo } from "../../components/Notices";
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
      <div className="export-grid">
        <main className="main" style={{ padding: 0, background: "#000", justifyContent: "center", alignItems: "center" }}>
          {files?.video
            ? <video className="result-video" src={files.video} controls autoPlay={false} aria-label="Dubbed video">
                <track kind="subtitles" src={files.subtitles} srcLang="en" label="Subtitles" default />
              </video>
            : files ? null
            : <p className="lbl" style={{ color: "#C9CED6" }}>{got && got.of > 0 ? `Getting the dubbed video ${Math.floor((got.got * 100) / got.of)}%` : "Waiting for the host to export"}</p>}
        </main>
        <aside className="export-files">
          <div className="phd"><span>Download</span></div>
          {/* The host's whole export, zipped (Jakub, 17 Dec 22:14), with a real button (21:26). */}
          {files && (
            <div className="result-dl">
              <span><span style={{ fontWeight: 500, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={files.zip.name}>{files.zip.name}</span>
                <span className="lbl mono">ZIP, {size(files.zip.size)}</span></span>
              <button type="button" className="btn" aria-label={`Download ${files.zip.name}`} disabled={!player.saveResult} onClick={() => void save(() => player.saveResult!())}>
                <Icon name="download" size={14} />Download</button>
            </div>
          )}
          {offer && player.wantProject && player.saveProject && (
            <div className="result-dl">
              <span><span style={{ fontWeight: 500, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={offer.name}>{offer.name}</span>
                <span className="lbl mono">Project file, {size(offer.size)}</span></span>
              <button type="button" className="btn" aria-label={`Download ${offer.name}`} disabled={!!getting} onClick={getProject}>
                <Icon name="download" size={14} />{getting ? `Getting ${getting.of ? Math.floor((getting.got * 100) / getting.of) : 0}%` : "Download"}</button>
            </div>
          )}
          <CastTakes roles={view.roles ?? []} />
        </aside>
      </div>
      <footer className="footer">
        {error
          ? <div role="alert" className="footer-status err">{error}</div>
          : <div role="status" className="footer-status">
              <Notices items={[
                saved ? <SavedTo saved={saved.path} show={player.showFile && ((p) => player.showFile!(p))} />
                  : whole && <span className="notice"><span className="dot" style={{ background: "var(--ok)" }} />Finished</span>,
              ]} />
            </div>}
        <button type="button" className="btn" onClick={onLobby}>Back to lobby</button>
      </footer>
      {told && <SavedDialog saved={told} onClose={() => setTold(null)} />}
    </>
  );
}
