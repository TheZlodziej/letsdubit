// DUB-91, Jakub, 23 Dec: "native window controls in macos".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const json = (p: string) => JSON.parse(readFileSync(resolve(__dirname, "../../client/desktop/src-tauri", p), "utf8"));
const base = () => json("tauri.conf.json").app.windows[0];

describe("The Mac window", () => {
  it("has the system's buttons over the app's own bar", () => {
    expect(json("tauri.macos.conf.json").app?.windows).toHaveLength(1);
    expect(json("tauri.macos.conf.json").app.windows[0]).toMatchObject({ decorations: true, titleBarStyle: "Overlay", hiddenTitle: true });
  });

  // Tauri replaces the whole list of windows for a platform, so the Mac's repeats the rest.
  it("is otherwise the same window as on Windows and Linux", () => {
    const { titleBarStyle: _s, hiddenTitle: _h, trafficLightPosition: _t, ...rest } = json("tauri.macos.conf.json").app?.windows[0] ?? {};
    expect({ ...rest, decorations: false }).toEqual(base());
  });

  it("only there may the app close a window whose close it holds", () => {
    const cap = json("capabilities/macos.json");
    expect(cap).toMatchObject({ platforms: ["macOS"], windows: ["main"], permissions: ["core:window:allow-destroy"] });
    expect(json("capabilities/default.json").permissions).not.toContain("core:window:allow-destroy");
  });

  it("Windows and Linux keep the drawn buttons", () => {
    expect(base().decorations).toBe(false);
    for (const p of ["windows", "linux"]) expect(json(`tauri.${p}.conf.json`).app?.windows, p).toBeUndefined();
  });
});
