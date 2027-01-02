import { andPeople } from "../../components/peopleList";
import type { LeftParty } from "../../ports";
import type { NewNote } from "./notes";
import { t } from "../../language";

/** The notification about the party the app left open when it crashed (DUB-220). */
export const LEFT_PARTY = "left party";

/** No internet: whether it's still open isn't known yet, and the app asks again. */
export const mayBeOpen = ({ code }: LeftParty): NewNote =>
  ({ kind: "lost", title: code ? t("app.may_be_open", { code }) : t("app.may_be_open_local"), text: t("app.asks_later"), key: LEFT_PARTY });

/** The question about it was closed without an answer. */
export const stillOpen = ({ code, people = [] }: LeftParty, openAgain: () => void): NewNote => ({
  kind: "warn", title: code ? t("app.still_open", { code }) : t("app.still_open_local"), key: LEFT_PARTY,
  text: people.length ? t("app.wait_for_you", { names: andPeople(people), n: people.length }) : undefined,
  action: { label: t("app.open_again"), run: openAgain },
});

/** How long to wait before asking the server again, in ms: twice as long each time. */
export const askAgainIn = (tries: number) => Math.min(5_000 * 2 ** tries, 60_000);
