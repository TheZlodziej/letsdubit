// Same rules as client/core's profile module (both are tested against
// tests/fixtures/profile-cases.json). The UI checks as you type; core checks on save.
import { t } from "../../language";

export type NameError = "empty" | "too_long" | "bad_character";
type RelayError = "empty" | "scheme" | "no_host" | "ipv6_brackets";
type WebError = "scheme" | "no_host";

const MAX_NAME_CHARS = 24;

export function checkName(raw: string): NameError | null {
  const name = raw.trim();
  if (name === "") return "empty";
  if ([...name].length > MAX_NAME_CHARS) return "too_long";
  // Same as Rust's char::is_control: C0 and C1 control characters.
  if (/[\u0000-\u001f\u007f-\u009f]/.test(name)) return "bad_character";
  return null;
}

export function checkRelay(raw: string): RelayError | null {
  const url = raw.trim();
  if (url === "") return "empty";
  const m = /^wss?:\/\//i.exec(url);
  if (!m) return "scheme";
  const host = url.slice(m[0].length).split("/")[0];
  if (host === "" || /\s/.test(host)) return "no_host";
  if (!ipv6BracketedRight(host)) return "ipv6_brackets";
  return null;
}

/** `[v6]`, `[v6]:port`, or a host with at most one colon (`name:port`). */
function ipv6BracketedRight(host: string): boolean {
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end > 0 && (end === host.length - 1 || host[end + 1] === ":");
  }
  return !host.includes("]") && host.split(":").length <= 2;
}

/** The browser join page address; empty is fine. */
export function checkWeb(raw: string): WebError | null {
  const url = raw.trim();
  if (url === "") return null;
  const m = /^https?:\/\//i.exec(url);
  if (!m) return "scheme";
  const host = url.slice(m[0].length).split("/")[0];
  if (host === "" || /\s/.test(host)) return "no_host";
  return null;
}

/** Messages by what is wrong, in the language shown when they're read. */
const inWords = <K extends string>(keys: Record<K, string>): Record<K, string> =>
  Object.defineProperties({}, Object.fromEntries(Object.entries<string>(keys).map(([k, key]) => [k, { enumerable: true, get: () => t(key) }]))) as Record<K, string>;

export const nameMessage = inWords<NameError>({ empty: "rules.name_empty", too_long: "rules.name_long", bad_character: "rules.name_letters" });

/** Why the party said no, in the same words everywhere. */
export const partyMessage = Object.assign(inWords({
  nameLength: "rules.name_length",
  noCode: "rules.no_code",
  noParty: "rules.no_party",
  full: "rules.full",
  removed: "rules.removed",
  badCode: "rules.bad_code",
  badLink: "rules.bad_link",
  localLink: "rules.local_link",
  unreachable: "rules.unreachable",
  notEncrypted: "rules.not_encrypted",
  outdated: "rules.outdated",
}), { taken: (name: string) => t("rules.taken", { name }) });

export const relayMessage = inWords<RelayError>({ empty: "rules.relay_empty", scheme: "rules.relay_scheme", no_host: "rules.relay_host", ipv6_brackets: "rules.relay_ipv6" });

export const webMessage = inWords<WebError>({ scheme: "rules.web_scheme", no_host: "rules.web_host" });
