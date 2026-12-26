// DUB-69, Jakub, 21 Dec: "macos does not detect microphone". macOS gives the microphone only to an app
// that says why (Info.plist) and, under the hardened runtime, is signed with the entitlement for it.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const tauri = resolve(__dirname, "../../client/desktop/src-tauri");
const read = (p: string) => (existsSync(resolve(tauri, p)) ? readFileSync(resolve(tauri, p), "utf8") : "");

// DUB-192: Apple asks for a reason with the question about the local network, which a player's Mac is asked on joining.
it("The local network on macOS is asked for with a reason", () => {
  expect(read("Info.plist")).toMatch(/<key>NSLocalNetworkUsageDescription<\/key>\s*<string>[^<]*network[^<]*<\/string>/);
});

describe("The microphone on macOS", () => {
  it("is asked for with a reason: without one macOS never asks", () => {
    expect(read("Info.plist")).toMatch(/<key>NSMicrophoneUsageDescription<\/key>\s*<string>[^<]*microphone[^<]*<\/string>/);
  });

  it("is in the app's signature, and nothing else is but what the shipped programs need", () => {
    const file = JSON.parse(read("tauri.conf.json")).bundle.macOS.entitlements;
    expect(file).toBe("Entitlements.plist");
    const plist = read(file);
    expect(plist).toMatch(/<key>com\.apple\.security\.device\.audio-input<\/key>\s*<true\/>/);
    // The three cs keys are for Deno and yt-dlp (DUB-90).
    expect([...plist.matchAll(/<key>com\.apple\.security\.(.*?)<\/key>/g)].map((m) => m[1])).toEqual([
      "device.audio-input", "cs.allow-jit", "cs.allow-unsigned-executable-memory", "cs.disable-library-validation",
    ]);
    expect(plist.match(/<key>/g)).toHaveLength(4);
  });
});
