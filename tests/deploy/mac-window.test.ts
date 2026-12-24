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

  // On every system since DUB-114: Alt+F4 and the taskbar's Close are held too.
  it("the app may close a window whose close it holds", () => {
    expect(json("capabilities/default.json")).toMatchObject({ windows: ["main"] });
    expect(json("capabilities/default.json").permissions).toContain("core:window:allow-destroy");
  });

  // ⌘Q ended the app without asking, and its takes with it (DUB-114): the system's own Quit can't be held.
  it("⌘Q closes the window, whose close can be held, instead of the system's Quit", () => {
    const src = (f: string) => readFileSync(resolve(__dirname, "../../client/desktop/src-tauri/src", f), "utf8");
    expect(src("main.rs")).toMatch(/#\[cfg\(target_os = "macos"\)\]\s+let builder = builder\.menu\(quit::menu\)\.on_menu_event\(quit::on_menu\);/);
    expect(src("quit.rs")).toContain('Some("CmdOrCtrl+Q")');
    expect(src("quit.rs")).toContain("w.close()");
    expect(src("quit.rs")).not.toMatch(/PredefinedMenuItem|w\.destroy\(/);
  });

  it("Windows and Linux keep the drawn buttons", () => {
    expect(base().decorations).toBe(false);
    for (const p of ["windows", "linux"]) expect(json(`tauri.${p}.conf.json`).app?.windows, p).toBeUndefined();
  });
});
