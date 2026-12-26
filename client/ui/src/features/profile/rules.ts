// Same rules as client/core's profile module (both are tested against
// tests/fixtures/profile-cases.json). The UI checks as you type; core checks on save.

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

export const nameMessage: Record<NameError, string> = {
  empty: "Type a name",
  too_long: "Use 24 characters or fewer",
  bad_character: "Use letters, numbers and spaces",
};

/** Why the party said no, in the same words everywhere. */
export const partyMessage = {
  taken: (name: string) => `${name} is taken. Pick another name.`,
  nameLength: "Use 1 to 24 characters.",
  noCode: "No party with this code.",
  noParty: "No party on this server yet.",
  full: "This party is full (8 people).",
  removed: "The host removed you from the party.",
  badCode: "A lobby code is 3 letters and 3 numbers, like KXR-428. It never has I, O, 0 or 1.",
  badLink: "Failed to join the lobby. The code in the link is wrong. Ask the host for it.",
  localLink: "This link is for a Local party. Pick Local and paste it there.",
  unreachable: "Can't reach this server. Check its address.",
  notEncrypted: "This server has no encrypted connection. Ask the host to update the app.",
  outdated: "This server runs another version of Let's dub it! Update the app, or ask the host to.",
};

export const relayMessage: Record<RelayError, string> = {
  empty: "Type the relay server address",
  scheme: "Use an address that starts with ws:// or wss://",
  no_host: "Add the server name after ws:// or wss://",
  ipv6_brackets: "Put an IPv6 address in square brackets, like ws://[2001:db8::7]:7777",
};

export const webMessage: Record<WebError, string> = {
  scheme: "Use an address that starts with http:// or https://",
  no_host: "Add the server name after http:// or https://",
};
