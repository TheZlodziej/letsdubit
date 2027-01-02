import { ConfirmDialog } from "../../components/ConfirmDialog";
import { t, tAround } from "../../language";

/** Asked before a player is removed, in the lobby (DUB-85) and on Local server (DUB-138). */
export function RemovePlayerDialog({ name, plays, recording = false, onYes, onNo }: { name: string; /** They have a character. */ plays: boolean; /** In a game: the takes that came stay (DUB-219). */ recording?: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <ConfirmDialog kind="warn" title={tAround("lobby.remove_title", "name", name)} yes={t("lobby.remove_yes")} no={t("common.cancel")} onYes={onYes} onNo={onNo}>
      {t("lobby.rejoin", { name })}
      {plays && ` ${recording ? t("progress.removed_takes") : t("lobby.gets_original", { name })}`}
    </ConfirmDialog>
  );
}
