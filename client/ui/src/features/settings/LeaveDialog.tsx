import { ConfirmDialog } from "../../components/ConfirmDialog";
import { t } from "../../language";

/** Asked when you leave Settings or the line editor with changes you have not saved. */
export function LeaveDialog({ project, onStay, onLeave, onSave }: { /** The project being edited; in Settings there is none. */ project?: string; onStay: () => void; onLeave: () => void; onSave: () => void }) {
  return (
    <ConfirmDialog kind="warn" title={t("settings.leave")} yes={t("settings.discard")} no={t("settings.keep_editing")} onYes={onLeave} onNo={onStay} save={onSave} wide>
      {project ? t("app.being_edited", { name: project }) : t("settings.unsaved_lost")}
    </ConfirmDialog>
  );
}
