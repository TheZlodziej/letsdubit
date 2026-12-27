import { useMemo } from "react";
import { t } from "../../language";

type Closing = { closesIn?: number | null };

/** When everyone is warned, in seconds before the lobby closes. */
const WARNINGS = [300, 60];
/** How many of the warnings are due. */
export const warned = ({ closesIn }: Closing): number => (closesIn ? WARNINGS.filter((s) => closesIn <= s).length : 0);

/** When the server closes a lobby that waits for a game (DUB-196), "" while that's not soon. It still holds a little
 *  later: "within 5 minutes". */
export const closesSoon = (v: Closing): string => (warned(v) ? t("lobby.closes_soon", { n: Math.ceil(v.closesIn! / 60) }) : "");

/** Whether that is why the lobby closed. */
export const closedIdle = ({ closesIn }: Closing): boolean => closesIn === 0;

/** The moment it closes. Called where it's there on every screen, so the time runs on while the lobby isn't shown. */
export function useClosesAt(view: Closing | null | undefined): number | null {
  const closesIn = view?.closesIn;
  return useMemo(() => (closesIn ? Date.now() + closesIn * 1000 : null), [closesIn]);
}
