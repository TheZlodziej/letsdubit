// Result on a phone (DUB-197): the video with its controls under it, who played whom, and the downloads at the bottom.
import type { RefObject } from "react";
import type { PlayerPort, PlayerView } from "../../ports";
import { ColourSquare } from "../../components/Colour";
import { BigButton, IconButton, PhoneScreen } from "../../components/phone/PhoneScreen";
import { Scroll } from "../../components/phone/Scroll";
import { errors } from "../../components/StatusBar";
import { VideoPlayer, type Resume } from "../../components/VideoPlayer";
import { size } from "../projects/format";
import { CONNECTIONS } from "../notifications/partyNotes";
import { useResult } from "./useResult";
import { t } from "../../language";

const percent = ({ got, of }: { got: number; of: number }) => (of ? Math.floor((got * 100) / of) : 0);

export function PhoneResult({ view, player, resume, onLobby }: { view: PlayerView; player: PlayerPort; resume?: RefObject<Resume | null>; onLobby: () => void }) {
  const { got, notKept, whole, files, saving, download, offer, getting, getProject, keepAgain, wrong, failed, away } = useResult(view, player);
  const played = view.played?.length ? view.played : view.roles ?? [];
  const again = !files && !!notKept && !!player.keepResult;
  const project = offer ? t("result.download_name", { name: `${offer.name}, ${t("result.project_file", { size: size(offer.size) })}` }) : t("common.project");
  // Only while it says so itself: that the party ended comes as a notification (DUB-221).
  return (
    <PhoneScreen className="ph-result" title={t("nav.result")} back={{ name: t("common.back_to_lobby"), go: onLobby }} messages={[...errors(wrong || ""), away]} told={away ? CONNECTIONS : undefined}
      dock={<>
        <BigButton name={t("result.download_name", { name: files?.zip.name ?? t("common.dubbed_video") })} caption={t("common.download")} icon="download"
          disabled={!again && (!files || !player.saveResult || !whole || saving)} onClick={again ? keepAgain : download} />
        {player.wantProject && player.saveProject && (
          <span className="ph-end"><IconButton name={project} icon="projects" disabled={!offer || !!getting || saving} onClick={getProject} />
            <span aria-hidden="true">{getting && !away ? `${percent(getting)}%` : t("common.project")}</span></span>
        )}
      </>}>
      <VideoPlayer src={files?.video ?? null} subtitles={files?.subtitles} resume={resume}>
        <div role="status" className="ph-wait">
          <span>{files ? t("result.no_video") : notKept ? t("result.video_not_saved") : failed ? failed : got && got.of > 0 ? t("result.getting_it") : t("result.waiting_export")}</span>
          {!files && !notKept && !failed && got && got.of > 0 && <span className="ph-sum-row"><progress max={100} value={percent(got)} aria-label={t("result.getting_it")} /><span className="mono">{percent(got)}%</span></span>}
        </div>
      </VideoPlayer>
      <Scroll className="ph-list ph-cast">
        <h2 className="h2">{t("common.cast")}</h2>
        {played.map((r) => (
          <div key={r.name} className="ph-person">
            <ColourSquare colour={r.colour} />
            <span className="grow"><span className="b cut">{r.name}</span><span className="ph-soft cut">{r.playedBy ?? t("common.original_voice")}</span></span>
            {r.playedBy && <span className="mono ph-soft">{t("cast.takes", { n: r.takes ?? 0 })}</span>}
          </div>
        ))}
      </Scroll>
    </PhoneScreen>
  );
}
