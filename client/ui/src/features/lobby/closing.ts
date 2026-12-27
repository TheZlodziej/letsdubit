import { t } from "../../language";

type Closing = { closesIn?: number | null };

/** When the server closes a lobby that waits for a game (DUB-196), "" while it doesn't. It still holds a little later:
 *  "within 5 minutes". */
export const closesSoon = ({ closesIn }: Closing): string => (closesIn ? t("lobby.closes_soon", { n: Math.ceil(closesIn / 60) }) : "");

/** Whether that is why the lobby closed. */
export const closedIdle = ({ closesIn }: Closing): boolean => closesIn === 0;
