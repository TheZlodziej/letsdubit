// DUB-52: every installer opens .dubit project files with the app, and shows them with the
// project-file icon (Jakub, 20 Dec 13:02: "associate an icon to those - dubit icon with a cog/arrow/file").
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const tauri = resolve(__dirname, "../../client/desktop/src-tauri");
const read = (p: string) => (existsSync(resolve(tauri, p)) ? readFileSync(resolve(tauri, p), "utf8") : "");
const json = (p: string) => JSON.parse(read(p) || "{}");
const association = () => (json("tauri.conf.json").bundle?.fileAssociations ?? [])[0] ?? {};
const CLASS = "LetsDubIt.Project";
const MIME = "application/x-letsdubit-project";

describe("The .dubit file type", () => {
  it("is registered by every installer, as a Let’s dub it! project the app edits", () => {
    expect(association()).toMatchObject({ ext: ["dubit"], name: CLASS, description: "Let’s dub it! project", role: "Editor", mimeType: MIME });
    expect(association().exportedType?.identifier).toBe("app.letsdubit.project");
  });

  it("has its own icon, made from one drawing", () => {
    expect(read("icons/project-file.svg")).toContain("<svg");
    for (const f of ["project-file.ico", "project-file.icns", "project-file.png"]) expect(existsSync(resolve(tauri, "icons", f)), f).toBe(true);
    expect(readFileSync(resolve(tauri, "icons/project-file.icns")).subarray(0, 4).toString()).toBe("icns");
  });

  it("on Windows: the installer ships the icon and sets it as the file type's icon", () => {
    const win = json("tauri.windows.conf.json").bundle;
    expect(win?.resources).toEqual({ "icons/project-file.ico": "project-file.ico" });
    const hook = read(win?.windows?.nsis?.installerHooks ?? "missing");
    expect(hook).toContain("!macro NSIS_HOOK_POSTINSTALL");
    expect(hook).toContain(`Software\\Classes\\${CLASS}\\DefaultIcon`);
    expect(hook).toContain("$INSTDIR\\project-file.ico");
  });

  it("on macOS: the app's Info.plist names the icon, which ships in Resources", () => {
    expect(json("tauri.macos.conf.json").bundle?.resources).toEqual({ "icons/project-file.icns": "project-file.icns" });
    const plist = read("Info.plist");
    expect(plist).toContain("<key>CFBundleTypeIconFile</key>\n      <string>project-file.icns</string>");
    expect(plist).toContain("<key>UTTypeIconFile</key>\n      <string>project-file.icns</string>");
    expect(plist).toContain("<string>app.letsdubit.project</string>");
    expect(plist).toContain("<string>dubit</string>");
  });

  it("on Linux: the .deb installs the MIME type and its icon", () => {
    const files = json("tauri.linux.conf.json").bundle?.linux?.deb?.files ?? {};
    expect(files["/usr/share/mime/packages/letsdubit.xml"]).toBe("linux/letsdubit-mime.xml");
    expect(files[`/usr/share/icons/hicolor/256x256/mimetypes/${MIME.replace("/", "-")}.png`]).toBe("icons/project-file.png");
    const mime = read("linux/letsdubit-mime.xml");
    expect(mime).toContain(`<mime-type type="${MIME}">`);
    expect(mime).toContain('<glob pattern="*.dubit"/>');
  });

  it("the base config still bundles no resources (cargo test and tauri dev don't need them)", () => {
    expect(json("tauri.conf.json").bundle?.resources).toBeUndefined();
  });
});
