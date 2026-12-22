// Jakub, 17 Dec 15:16: "saved to... notification should trim the path to certain amount of characters when its too long".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { shortPath } from "../../client/ui/src/components/shortPath";

const LONG = "C:\\Users\\minekuba\\Videos\\Let's dub it!\\Saul Shows Mesa Verde His New Commercial _ Wexler V. Goodman _ Better Call Saul 2026-12-17 (3)";

describe("Long paths are shortened (DUB-29)", () => {
  it("keeps a short path as it is", () => {
    expect(shortPath("D:\\Dubbing\\Space Pirates 2026-12-16")).toBe("D:\\Dubbing\\Space Pirates 2026-12-16");
  });

  it("keeps the drive and the end of a long one, at most 60 characters", () => {
    const s = shortPath(LONG);
    expect(s.length).toBeLessThanOrEqual(60);
    expect(s.startsWith("C:\\…")).toBe(true);
    expect(s.endsWith("Better Call Saul 2026-12-17 (3)")).toBe(true);
    expect(shortPath("/home/jakub/Videos/a/really/long/folder/name/that/goes/on/and/on/Space Pirates")).toMatch(/^\/home\/…/);
  });

  it("Export and the result screen show it shortened, the whole path on hover", () => {
    // The path is a button that opens the folder now (Jakub, 17 Dec 22:50), in one place both screens use.
    const notices = readFileSync(resolve(__dirname, "../../client/ui/src/components/StatusBar.tsx"), "utf8");
    expect(notices).toMatch(/title=\{saved\}[^>]*>\{shortPath\(saved\)\}<\/button>/);
    for (const f of ["features/export/ExportScreen.tsx", "features/result/ResultScreen.tsx"]) {
      expect(readFileSync(resolve(__dirname, "../../client/ui/src", f), "utf8"), f).toMatch(/<SavedTo saved=\{saved(\.path)?\}/);
    }
  });
});

// Jakub, 17 Dec 15:18: "when exporting video, "Show folder" button should say "Show in folder"".
describe("Show in folder (DUB-29)", () => {
  it("no button says Show folder", () => {
    for (const f of ["features/export/ExportScreen.tsx", "features/result/ResultScreen.tsx"]) {
      expect(readFileSync(resolve(__dirname, "../../client/ui/src", f), "utf8"), f).not.toContain(">Show folder<");
    }
  });
});
