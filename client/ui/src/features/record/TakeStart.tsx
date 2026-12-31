import { ValueField } from "../../components/ValueField";
import { t } from "../../language";
import { offsetText } from "./TakeStatus";
import { MOVE_MS } from "./useRecord";

/** How far the take is moved, typed in seconds (Jakub, 31 Dec: "you should be able to enter dub start manually too"). */
export function TakeStart({ offset, move, disabled }: { offset: number; move: (ms: number) => void; disabled: boolean }) {
  return <ValueField label={t("record.take_start")} className="take-start" data-moved={offset !== 0 || undefined} value={offset / 1000} text={offsetText(offset)} min={-MOVE_MS / 1000} max={MOVE_MS / 1000} step={0.01}
    disabled={disabled} onChange={(s) => move(Math.round(s * 1000))} leave />;
}
