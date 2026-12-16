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
