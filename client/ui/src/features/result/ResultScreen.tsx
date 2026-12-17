// P5 Watch the result (DUB-14): the dubbed video, downloads, and who played whom.
import { Icon } from "../../components/Icon";
import { shortPath } from "../../components/shortPath";
import { useEffect, useState } from "react";
import type { PlayerPort, PlayerView, ResultFiles } from "../../ports";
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
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!whole) return;
    let live = true;
    player.result?.().then((f) => live && setFiles(f), () => {});
    return () => { live = false; };
  }, [whole, player]);

  const save = async () => {
    setError(""); setSaved(null);
    try { setSaved(await player.saveResult!()); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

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
              <button type="button" className="btn" aria-label={`Download ${files.zip.name}`} disabled={!player.saveResult} onClick={() => void save()}>
                <Icon name="download" size={14} />Download</button>
            </div>
          )}
          <div className="phd" style={{ marginTop: 12 }}><span>Cast</span></div>
          <ul aria-label="Cast" className="result-cast">
            {(view.roles ?? []).map((r) => (
              <li key={r.name}>
                <span style={{ display: "inline-block", width: 12, height: 12, background: r.colour }} aria-hidden="true" />
                <span>{r.name}</span>
                <span className="lbl">{r.playedBy ?? "Original voice"}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
      <footer className="footer">
        {error
          ? <div role="alert" className="footer-status err">{error}</div>
          : <div role="status" className="footer-status">
              {saved
                ? <><span className="dot" style={{ background: "var(--ok)" }} /><span title={saved}>Saved to {shortPath(saved)}</span>
                    {player.showFile && <button type="button" className="btn" onClick={() => player.showFile!(saved)}>Show in folder</button>}</>
                : whole ? <><span className="dot" style={{ background: "var(--ok)" }} /><span>Finished</span></> : null}
            </div>}
        <button type="button" className="btn" onClick={onLobby}>Back to lobby</button>
      </footer>
    </>
  );
}
