import { useEffect, useState } from "react";
import type { PlayerPort, PlayerView, ResultFiles } from "../../ports";
import { problemMessage } from "../player/PlayerLobby";
import { gettingFailed } from "./gettingFailed";
import { NOT_KEPT, type Downloads } from "./useDownloads";
import { t } from "../../language";

/** What the host sent and saving it. The wide and the phone view show it (DUB-197). */
export function useResult(view: PlayerView, player: PlayerPort, { saved, setSaved, error, saving, save, offer, getting, getProject, cut: projectCut }: Downloads) {
  const got = view.result;
  // All in, but not kept yet: Download tries again.
  const notKept = view.resultNotKept ?? null;
  const whole = !!got && got.of > 0 && got.got >= got.of && !notKept;
  const [files, setFiles] = useState<ResultFiles | null>(null);

  // Taken back while the host exports again (DUB-89).
  const gone = !got;
  useEffect(() => { if (gone) { setFiles(null); setSaved(null); } }, [gone, setSaved]);
  useEffect(() => {
    if (!whole) return;
    let live = true;
    player.result?.().then((f) => live && setFiles(f), () => {});
    return () => { live = false; };
  }, [whole, player]);

  // Once there is room it goes on to what Download does.
  const [again, setAgain] = useState(false);
  useEffect(() => {
    if (!again || !whole || !files) return;
    setAgain(false);
    void save(() => player.saveResult!());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [again, whole, files]);
  const keepAgain = () => { setAgain(true); void player.keepResult!(); };
  // The host can't send the rest of it any more (DUB-208).
  const cut = view.status === "ended" && !!view.projectFile?.getting && t("result.failed_alone", { reason: t("reasons.party_over") });
  // Nothing comes while the host or this player is away: the percentage would stand still.
  const failed = gettingFailed(view);
  const away = whole && !getting ? null : problemMessage(view);
  const wrong = error || cut || (notKept && t(NOT_KEPT[notKept])) || (offer?.notKept && t(NOT_KEPT[offer.notKept]));
  const download = () => void save(() => player.saveResult!());

  return { got, notKept, whole, files, saved, saving, download, offer, getting, getProject, keepAgain, wrong, failed, away, projectCut };
}
