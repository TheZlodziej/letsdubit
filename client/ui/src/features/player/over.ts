import { message, type Message } from "../../components/StatusBar";
import type { PlayerView } from "../../ports";
import { closedIdle } from "../lobby/closing";
import { partyMessage } from "../profile/rules";
import { gettingFailed } from "../result/gettingFailed";
import { t } from "../../language";

/** Why the party ended, or the dubbed video that won't come because of it (DUB-208, DUB-220). */
export function overMessage(view: PlayerView): (Message & { text: string }) | null {
  const host = view.hostName ?? t("common.the_host_first");
  const say = (kind: "err" | "info", text: string) => message(kind, text) as Message & { text: string };
  const failed = gettingFailed(view);
  // A game was on, or it's over and its video isn't here.
  const noVideo = !view.cancelled && !view.result && (!!view.recording || !!view.played?.length);
  switch (view.ended) {
    case "kicked": return say("err", partyMessage.removed);
    case "replaced": return say("info", t("lobby.replaced"));
  }
  if (failed) return say("err", failed);
  switch (view.ended) {
    case "server_lost": return say("err", t("notes.ended_server"));
    case "host_lost": return say("err", t("lobby.host_gone", { host }));
  }
  return say("info", closedIdle(view) ? t("lobby.closed_idle") : t(noVideo ? "lobby.closed_no_video" : "lobby.closed_by", { host }));
}
