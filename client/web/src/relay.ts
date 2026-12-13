// Where the browser finds the relay: ?relay=… for testing, else the same
// server under /relay (Caddy, and Vite in development, pass it on).
export function relayUrl(loc: Location = location): string {
  const asked = new URLSearchParams(loc.search).get("relay");
  if (asked) return asked;
  return `${loc.protocol === "https:" ? "wss:" : "ws:"}//${loc.host}/relay`;
}
