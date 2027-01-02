import { useEffect, useState } from "react";
import type { NotKept, PlayerPort, PlayerView, Saved } from "../../ports";
import type { Message } from "../../components/StatusBar";
import { isLive } from "../player/usePlayer";
import { t, reason } from "../../language";

/** Why what the host sent couldn't be kept on this computer (DUB-157). */
export const NOT_KEPT: Record<NotKept, string> = { disk_full: "result.disk_full", other: "result.not_kept" };

export type Downloads = ReturnType<typeof useDownloads>;

/** What a player saves of a game, and the project file on its way (DUB-55). It goes on when Result is closed (DUB-220), so
 *  the app keeps it, not a screen. */
export function useDownloads(view: PlayerView, player: PlayerPort | undefined) {
  const [saved, setSaved] = useState<Saved | null>(null);
  // The desktop app says which tab lists what it saved, in a dialog (DUB-66); a browser's own download says it.
  const [told, setTold] = useState<(Saved & { tab: string }) | null>(null);
  const [error, setError] = useState("");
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
  // The next game, or another party.
  const over = !!view.recording || !isLive(view.status) && view.status !== "ended";
  useEffect(() => { if (over) { setError(""); setSaved(null); } }, [over]);

  // The party's project, when the host lets players save it (DUB-55): Download asks for it, and it's saved once it's in.
  // Once the party ended the host can't send it any more (DUB-115).
  const offer = view.projectFile && (view.projectFile.saved || isLive(view.status)) ? view.projectFile : null;
  const [asked, setAsked] = useState(false);
  useEffect(() => { if (!offer) setAsked(false); }, [offer]);
  useEffect(() => {
    if (!asked || !offer?.saved) return;
    setAsked(false);
    void save(() => player!.saveProject!());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, offer?.saved]);
  useEffect(() => { if (offer?.notKept) setAsked(false); }, [offer?.notKept]);
  const getProject = () => {
    if (offer?.saved) { void save(() => player!.saveProject!()); return; }
    setError("");
    setAsked(true);
    player!.wantProject!().catch((e) => setError(t("result.failed_alone", { reason: reason(e) })));
  };
  const getting = offer?.getting ?? null;
  /** It was on its way when the connection was lost: asked for again, it starts over. */
  const cut: Message | null = offer?.cut && !getting && !offer.saved
    ? { kind: "err", text: t("result.project_failed", { reason: t("reasons.connection_lost") }), action: { label: t("common.try_again"), icon: "retry", run: getProject } } : null;
  /** What the lobby says about it. */
  const messages: (Message | null)[] = [
    cut,
    offer?.notKept ? { kind: "err", text: t(NOT_KEPT[offer.notKept]) } : null,
    error ? { kind: "err", text: error } : null,
    getting && !view.hostAway && view.status === "joined"
      ? { kind: "work", id: "project file", text: t("result.getting_project", { percent: getting.of ? Math.floor((getting.got * 100) / getting.of) : 0 }) } : null,
  ];

  return { saved, setSaved, told, setTold, error, saving, save, offer, getting, getProject, cut, messages };
}
