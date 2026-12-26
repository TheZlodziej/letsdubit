import type { ServerStatus } from "../../ports";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { message } from "../../components/StatusBar";
import { t } from "../../language";

/** That the Mac's firewall keeps players out of the Local party, for as long as it does (DUB-192). */
export const firewallMessage = (server: ServerStatus | null | undefined, onAllow?: () => void) =>
  server?.blocked === "all" ? message("warn", t("server.blocked_all"))
  : server?.blocked === "app" ? message("warn", t("server.blocked"), onAllow && <button type="button" className="btn" onClick={onAllow}>{t("server.allow_yes")}</button>)
  : null;

/** Asks before macOS does, as Windows asks by itself (Jakub, 26 Dec: "can we have popup for the temporary firewall
 *  exception?? like we do on windows"). */
export function AllowPlayersDialog({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return <ConfirmDialog kind="ask" title={t("server.allow")} yes={t("server.allow_yes")} no={t("common.cancel")} onYes={onYes} onNo={onNo}>{t("server.allow_text")}</ConfirmDialog>;
}
