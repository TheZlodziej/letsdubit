import { useCallback, useEffect, useRef, useState } from "react";
import type { PlayerView } from "../../ports";
import { isLive } from "../player/usePlayer";
import { t } from "../../language";

/** How the game a player was in ended, for Result and the lobby, until the next one starts (DUB-219): the host ended the
 *  recording, and whether what was being said then is kept, or cancelled the game. */
export function useGameEnd(view: PlayerView) {
  const live = isLive(view.status);
  const recording = live && !!view.recording;
  const [end, setEnd] = useState<"ended" | "cancelled" | null>(null);
  const [last, setLast] = useState(false);
  const was = useRef(recording);
  useEffect(() => {
    if (!live || recording) { setEnd(null); setLast(false); }
    else if (was.current) setEnd(view.cancelled ? "cancelled" : "ended");
    was.current = recording;
  }, [live, recording]); // eslint-disable-line react-hooks/exhaustive-deps
  /** What was being said when Record closed is kept: news only if the host closed it. */
  const onLastKept = useCallback(() => { if (!was.current) setLast(true); }, []);
  const host = view.hostName ?? t("common.the_host_first");
  return {
    ended: end === "ended" ? [t("result.ended_by", { host }), last && t("result.last_line_kept")].filter(Boolean).join(" ") : "",
    cancelled: end === "cancelled" ? t("notes.cancelled", { host }) : "",
    onLastKept,
  };
}
