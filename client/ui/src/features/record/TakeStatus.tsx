import type { TakeState } from "../../ports";
import { Status, type StatusName } from "../../components/Status";
import { t } from "../../language";

const STATUS: Record<TakeState, string> = {
  todo: "status.todo",
  recorded: "status.recorded",
  kept: "common.saved",
  later: "status.later",
  moved: "status.moved",
};

const TAKE: Record<TakeState, StatusName> = { todo: "todo", recorded: "recorded", kept: "kept", later: "later", moved: "moved" };

/** Where a line is: To record, Recorded, Saved, Left for later. */
export function TakeStatus({ state }: { state: TakeState }) {
  return <span className="rec-state" data-state={state}><Status is={TAKE[state]} text={t(STATUS[state])} iconOnly /></span>;
}

/** How much of the original voice is heard, 0 to 1. */
export const hearText = (hear: number) => (hear === 0 ? t("common.muted") : hear === 1 ? t("record.as_it_is") : `${Math.round(hear * 100)}%`);

export const offsetText = (ms: number) => `${ms < 0 ? "−" : ms > 0 ? "+" : ""}${Math.abs(ms / 1000).toFixed(2)} s`;
