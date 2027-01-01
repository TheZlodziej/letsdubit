import { Icon } from "../../components/Icon";
import type { PlayerView } from "../../ports";
import { t } from "../../language";

const mine = (view: PlayerView) => (view.roles ?? []).filter((r) => r.playedBy === view.name);

/** Why Record your lines is off, for the status bar (DUB-138); "" when it isn't. */
export const clipsMissing = (view: PlayerView): string =>
  view.clips && mine(view).some((r) => (view.clips!.find((c) => c.character === r.name)?.count ?? 0) < r.lines) ? t("lobby.host_clips") : "";

/** A player's way to Record, one button for all their characters (Jakub, 18 Dec 01:01); it waits for their clips. */
export function RecordYourLines({ view, always = false, done = false, onRecord }: { view: PlayerView; /** There without a character too, off. */ always?: boolean; /** All are saved: something else is next. */ done?: boolean; onRecord: () => void }) {
  const none = !mine(view).length;
  if (none && !always) return null;
  const waiting = clipsMissing(view);
  return (
    <button type="button" className={done ? "btn" : "btn pri"} disabled={none || !!waiting} title={waiting || undefined} onClick={onRecord}>
      <Icon name="mic" />{t("common.record_your_lines")}</button>
  );
}
