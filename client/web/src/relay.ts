import { serverFrom } from "@letsdubit/ui/adapters/browser";

// Where the browser finds the relay: ?server=… for a local server's party (DUB-31), ?relay=… for testing,
// else the same server under /relay (Caddy, and Vite in development, pass it on).
export function relayUrl(loc: Location = location): string {
  const asked = serverFrom(loc.search, loc) ?? new URLSearchParams(loc.search).get("relay");
  if (asked) return asked;
  return `${loc.protocol === "https:" ? "wss:" : "ws:"}//${loc.host}/relay`;
}
