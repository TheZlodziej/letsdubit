import { useEffect, useState } from "react";
import type { NotKept, PlayerPort, PlayerView, ResultFiles, Saved } from "../../ports";
import { isLive } from "../player/usePlayer";
import { problemMessage } from "../player/PlayerLobby";
import { gettingFailed } from "./gettingFailed";
import { t, reason } from "../../language";

/** Why what the host sent couldn't be kept on this computer (DUB-157). */
const NOT_KEPT: Record<NotKept, string> = { disk_full: "result.disk_full", other: "result.not_kept" };

/** What the host sent and saving it. The wide and the phone view show it (DUB-197). */
export function useResult(view: PlayerView, player: PlayerPort) {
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
    } catch (e) { setError(t("result.failed_alone", { reason: reason(e) })); } finally { setSaving(false); }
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
    player.wantProject!().catch((e) => setError(t("result.failed_alone", { reason: reason(e) })));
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
  // The host can't send the rest of it any more (DUB-208).
  const cut = view.status === "ended" && !!view.projectFile?.getting && t("result.failed_alone", { reason: t("reasons.party_over") });
  // Nothing comes while the host or this player is away: the percentage would stand still.
  const failed = gettingFailed(view);
  const away = whole && !getting ? null : problemMessage(view);
  const wrong = error || cut || (notKept && t(NOT_KEPT[notKept])) || (offer?.notKept && t(NOT_KEPT[offer.notKept]));
  const download = () => void save(() => player.saveResult!());

  return { got, notKept, whole, files, saved, told, setTold, saving, download, offer, getting, getProject, keepAgain, wrong, failed, away };
}
