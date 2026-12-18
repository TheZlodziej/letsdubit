// AC7: the server setup guide covers what an owner needs.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const guide = resolve(__dirname, "../../docs/server-setup.md");

describe("server setup guide", () => {
  it.each(["## Requirements", "## Ports", "## Start", "## Change the port", "## HTTPS for browser players", "## Update"])(
    "has a %s section",
    (heading) => {
      const text = existsSync(guide) ? readFileSync(guide, "utf8") : "";
      expect(text).toContain(heading);
    },
  );

  it("names the relay's default port and the variable that changes it", () => {
    const text = existsSync(guide) ? readFileSync(guide, "utf8") : "";
    expect(text).toContain("7777");
    expect(text).toContain("LETSDUBIT_RELAY_PORT");
  });
});

// DUB-33 AC5: the Raspberry Pi with Cloudflare Tunnel section.
describe("server setup guide, Raspberry Pi", () => {
  const section = () => {
    const text = existsSync(guide) ? readFileSync(guide, "utf8") : "";
    const start = text.indexOf("## Raspberry Pi with Cloudflare Tunnel");
    return start < 0 ? "" : text.slice(start, text.indexOf("\n## ", start + 1) >>> 0);
  };

  it.each([
    "http://localhost:8080",
    "http://localhost:8081",
    "LETSDUBIT_BRANCH",
    "wss://<domain>/relay",
    "deploy/pi",
    "CF_ACCESS_CLIENT_ID",
    "CF_ACCESS_CLIENT_SECRET",
    "PI_SSH_KEY",
    "PI_KNOWN_HOSTS",
    "PI_SSH_HOST",
    "PI_SSH_USER",
    'command="',
    "PasswordAuthentication no",
  ])("mentions %s", (needle) => {
    expect(section()).toContain(needle);
  });
});
