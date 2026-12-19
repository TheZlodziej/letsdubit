// Jakub, 18 Dec 03:26: "but it needs https" (browsers only give the mic to https pages). On a LAN the address is an IP,
// and browsers send no server name for an IP, so Caddy must know which certificate to use without one.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const caddy = readFileSync(resolve(__dirname, "../../deploy/web/Caddyfile"), "utf8");

describe("HTTPS for browser players (DUB-34)", () => {
  it("answers https on a bare IP address too", () => {
    expect(caddy).toMatch(/^\{[^}]*default_sni\s+\{\$LETSDUBIT_DOMAIN\}[^}]*\}/m);
  });
});
