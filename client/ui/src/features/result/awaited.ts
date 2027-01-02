import { message, type Message } from "../../components/StatusBar";
import type { PlayerView } from "../../ports";
import { isLive } from "../player/usePlayer";
import { t } from "../../language";

/** What becomes of the dubbed video of a game that is over, while none is there (DUB-220). */
type Coming = "coming" | "again" | "resend" | "not_sent" | "none";

function coming(v: PlayerView): Coming {
  if (v.resultFailed) return v.hostInLobby ? "not_sent" : "resend";
  return v.hostInLobby ? "none" : v.exportingAgain ? "again" : "coming";
}

/** Whether the host is back in the lobby and no video comes of the game that is over. */
export const nothingComes = (v: PlayerView): boolean => isLive(v.status) && v.hostInLobby === true && !v.recording && !v.cancelled && !v.result;

/** In the lobby, for who played in it: `waits` is in place of waiting for the host to start, `info` beside it. */
export function awaitedInLobby(v: PlayerView): { waits?: Message | null; info?: Message | null } {
  const played = !!v.played?.some((r) => r.playedBy?.split(", ").includes(v.name));
  if (!isLive(v.status) || v.recording || v.cancelled || v.result || !played) return {};
  const host = v.hostName ?? t("common.the_host_first");
  switch (coming(v)) {
    case "none": return { info: message("info", t("lobby.went_back", { host })) };
    case "not_sent": return { info: message("info", t("lobby.video_not_sent", { host })) };
    case "resend": return { waits: message("work", t("lobby.sends_again", { host })) };
    case "again": return { waits: message("work", t("lobby.exports_again", { host })) };
    case "coming": return { waits: message("work", t("lobby.video_coming", { host: v.hostName ?? t("common.the_host") })) };
  }
}

/** On Result, in the video's place. */
export function awaitedOnResult(v: PlayerView): string {
  const host = v.hostName ?? t("common.the_host_first");
  switch (coming(v)) {
    case "none": return t("result.went_back", { host });
    case "not_sent": return t("lobby.video_not_sent", { host });
    case "resend": return t("lobby.sends_again", { host });
    case "again": return t("lobby.exports_again", { host });
    case "coming": return t("result.waiting_export");
  }
}

/** The host waits in the lobby: said on Result until it's left. */
export const hostWaits = (v: PlayerView): Message | null =>
  isLive(v.status) && v.hostInLobby && !v.hostAway && v.status === "joined"
    ? { kind: "info", text: t("lobby.waits_in_lobby", { host: v.hostName ?? t("common.the_host_first") }), stays: true } : null;
