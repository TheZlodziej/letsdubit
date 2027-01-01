// Same rules as client/core's profile module (both are tested against
// tests/fixtures/profile-cases.json). The UI checks as you type; core checks on save.
import { t } from "../../language";

export type NameError = "empty" | "too_long" | "bad_character";
type RelayError = "empty" | "scheme" | "no_host" | "ipv6_brackets";
type WebError = "scheme" | "no_host";

const MAX_NAME_CHARS = 24;
/** Most people in one lobby, the host included: the server lets no more in (`MAX_PLAYERS` in shared/protocol). */
export const MAX_PEOPLE = 8;

/** The same as `name_char` in shared/protocol (DUB-196): letters of any language, numbers, spaces and simple marks. */
const NAME_CHAR = new RegExp("^(?:" + [
  "[A-Za-z0-9 _.,:;!?'\"&()\\[\\]+#%@/-]",
  // Not in here: spaces and marks nobody sees, symbols, and emoji.
  "[^\\0-\\xa0\\xad\\u061c\\u180e\\u2000-\\u200f\\u2028-\\u202f\\u205f-\\u206f\\u2190-\\u2bff\\ud800-\\uf8ff\\ufe00-\\ufe0f\\ufeff\\ufff0-\\uffff\\u{1f000}-\\u{1faff}\\u{e0000}-\\u{10ffff}]",
].join("|") + ")$", "u");
const allowed = (name: string) => [...name].every((c) => NAME_CHAR.test(c));

/** What a name can't have in it is left out, and one line is left of it (`clean_name` in shared/protocol). */
export const cleanName = (raw: string): string => [...raw].map((c) => (NAME_CHAR.test(c) ? c : " ")).join("").split(" ").filter(Boolean).join(" ");

/** What is wrong with a project's name while it's typed; an empty one isn't. */
export const projectNameProblem = (raw: string): string => (allowed(raw.trim()) ? "" : t("rules.name_letters"));

export function checkName(raw: string): NameError | null {
  const name = raw.trim();
  if (name === "") return "empty";
  if ([...name].length > MAX_NAME_CHARS) return "too_long";
  if (!allowed(name)) return "bad_character";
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

/** Where browsers join a party on this Online server: its own site, when the server is under /relay as ours are. Null for any other. */
export function ownLinkBase(relay: string): string | null {
  const [, scheme, host] = /^(wss?):\/\/([^/]+)\/relay\/*$/i.exec(relay.trim()) ?? [];
  return host ? `${scheme.toLowerCase() === "ws" ? "http" : "https"}://${host}` : null;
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
  tooMany: "rules.too_many",
}), { taken: (name: string) => t("rules.taken", { name }) });

export const relayMessage = inWords<RelayError>({ empty: "rules.relay_empty", scheme: "rules.relay_scheme", no_host: "rules.relay_host", ipv6_brackets: "rules.relay_ipv6" });

export const webMessage = inWords<WebError>({ scheme: "rules.web_scheme", no_host: "rules.web_host" });
