// P5 Watch the result (DUB-14): the dubbed video, downloads, and who played whom.
import type { RefObject } from "react";
import { Icon } from "../../components/Icon";
import { SavedTo, StatusBar, errors, message } from "../../components/StatusBar";
import { VideoPlayer, type Resume } from "../../components/VideoPlayer";
import { CastTakes } from "../../components/CastTakes";
import { SavedDialog } from "../../components/SavedDialog";
import type { PlayerPort, PlayerView } from "../../ports";
import { isLive } from "../player/usePlayer";
import { size } from "../projects/format";
import { useResult } from "./useResult";
import { t } from "../../language";

interface Props {
  view: PlayerView;
  player: PlayerPort;
  /** Where the video goes on. */
  resume?: RefObject<Resume | null>;
  onLobby: () => void;
  /** Who ended the recording, until the dubbed video comes (DUB-219). */
  ended?: string;
}

/** Download works once in the app (Jakub, 22 Dec): then it's off and says Downloaded, until the host makes a new one
 *  (DUB-89). In a browser it stays on: the player may have refused or cancelled the download (DUB-120). */
function Download({ title, note, text = t("common.download"), done = false, disabled = false, off = false, onClick }: {
  title: string; note: string; text?: string; done?: boolean; disabled?: boolean;
  /** Nothing to download yet, or not allowed. */
  off?: boolean;
  onClick?: () => void;
}) {
  return (
    <div className={off ? "result-dl off" : "result-dl"}>
      <span className="col"><span className="b cut" title={title}>{title}</span><span className="lbl mono">{note}</span></span>
      <button type="button" className="btn" aria-label={t(done ? "result.downloaded_name" : "result.download_name", { name: title })} disabled={off || done || disabled} onClick={onClick}>
        <Icon name={done ? "check" : "download"} />{done ? t("common.downloaded") : text}</button>
    </div>
  );
}

const percent = ({ got, of }: { got: number; of: number }) => t("result.getting", { percent: of ? Math.floor((got * 100) / of) : 0 });

export function ResultScreen({ view, player, resume, onLobby, ended }: Props) {
  const { got, notKept, whole, files, saved, told, setTold, saving, download, offer, getting, getProject, keepAgain, wrong, failed, away } = useResult(view, player);
  return (
    <>
      <div className="panes result">
        <main className="card export-stage" aria-label={t("common.dubbed_video")}>
          {files?.video
            ? <VideoPlayer src={files.video} subtitles={files.subtitles} resume={resume} />
            : files ? <p>{t("result.no_video")}</p>
            : <p>{notKept ? t("result.video_not_saved") : failed ? failed : got && got.of > 0 ? t("result.getting_video", { percent: Math.floor((got.got * 100) / got.of) }) : t("result.waiting_export")}</p>}
        </main>
        <aside className="card export-side" aria-label={t("common.download")}>
          <section className="part">
          <h2 className="h2">{t("common.download")}</h2>
          {/* The host's whole export, zipped (Jakub, 17 Dec 22:14), with a real button (21:26). Both rows are there from the
              start, off until there is something to download (Jakub, 24 Dec, DUB-120). */}
          {files
            ? <Download title={files.zip.name} note={t("result.zip", { size: size(files.zip.size) })} done={whole && !!view.downloaded} disabled={!player.saveResult || !whole || saving} onClick={download} />
            : notKept && player.keepResult ? <Download title={t("common.dubbed_video")} note={t("common.not_saved")} onClick={keepAgain} />
            : <Download title={t("common.dubbed_video")} note={got && !failed ? t("result.on_its_way") : t("result.waiting")} off text={got && !failed ? percent(got) : undefined} />}
          {player.wantProject && player.saveProject && (offer
            ? <Download title={offer.name} note={t("result.project_file", { size: size(offer.size) })} done={!!offer.downloaded} disabled={!!getting || saving} onClick={getProject} text={getting && !away ? percent(getting) : undefined} />
            : <Download title={t("common.project")} note={isLive(view.status) ? t("result.not_allowed") : t("result.party_ended")} off />)}
          </section>
          <CastTakes fill roles={view.played?.length ? view.played : view.roles ?? []} />
        </aside>
      </div>
      <StatusBar messages={wrong ? [...errors(wrong), away] : [
        message("info", !got && ended),
        away,
        !away && !got && isLive(view.status) && message("work", t("result.waiting_export")),
        saved?.tab ? message("ok", <SavedTo saved={saved.path} show={player.showFile && ((p) => player.showFile!(p))} />) : whole && message("ok", t("result.finished")),
      ]}>
        <button type="button" className="btn" onClick={onLobby}><Icon name="back" />{t("common.back_to_lobby")}</button>
      </StatusBar>
      {told && <SavedDialog saved={told} onClose={() => setTold(null)} />}
    </>
  );
}
