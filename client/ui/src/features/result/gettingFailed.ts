import type { PlayerView } from "../../ports";
import { t } from "../../language";

/** Why the dubbed video that was on its way doesn't come: the host or the player lost connection, or the party ended
 *  (DUB-208). Null when none was, it's all in, or the host removed the player, which says enough. */
export function gettingFailed(view: PlayerView): string | null {
  const { result } = view;
  if (!result || (result.of > 0 && result.got >= result.of)) return null;
  const reason = view.status === "ended" ? view.ended !== "kicked" && t("reasons.party_over")
    : view.status === "reconnecting" ? t("reasons.connection_lost")
    : view.hostAway && t("result.host_lost", { host: view.hostName ?? t("common.the_host") });
  return reason ? t("result.get_failed", { reason }) : null;
}
