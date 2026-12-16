// AC5, AC5b: the desktop build runs in Docker, takes -Linux / -Windows,
// and leaves only the requested installers behind.
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { leftoverDockerObjects, repoRoot, runAsync, strayPaths } from "./helpers";

const BUILD_LABEL = "org.letsdubit.build";
const out = (os: string) => join(repoRoot, "dist", "desktop", os);

function build(...flags: ("linux" | "windows" | "bogus")[]) {
  if (process.platform === "win32") {
    const ps = flags.map((f) => `-${f[0].toUpperCase()}${f.slice(1)}`);
    return runAsync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "tools/build-desktop.ps1", ...ps]);
  }
  return runAsync("bash", ["tools/build-desktop.sh", ...flags.map((f) => `--${f}`)]);
}

describe("desktop build in Docker", () => {
  const before = strayPaths([]);
  beforeAll(() => rmSync(join(repoRoot, "dist"), { recursive: true, force: true }));

  it("-Linux produces only an AppImage and a .deb", async () => {
    const r = await build("linux");
    expect(r.code, r.out).toBe(0);
    const files = readdirSync(out("linux"));
    expect(files.some((f) => f.endsWith(".AppImage")), files.join(", ")).toBe(true);
    expect(files.some((f) => f.endsWith(".deb")), files.join(", ")).toBe(true);
    expect(files.filter((f) => !/\.(AppImage|deb)$/.test(f))).toEqual([]);
    expect(existsSync(out("windows"))).toBe(false);
  });

  it("-Windows produces only the NSIS installer", async () => {
    const r = await build("windows");
    expect(r.code, r.out).toBe(0);
    const files = readdirSync(out("windows"));
    expect(files.length, files.join(", ")).toBe(1);
    expect(files[0]).toMatch(/-setup\.exe$/);
  });

  it("an unknown flag fails with usage and builds nothing", async () => {
    rmSync(join(repoRoot, "dist"), { recursive: true, force: true });
    const r = await build("bogus");
    expect(r.code).not.toBe(0);
    expect(r.out.toLowerCase()).toContain("usage");
    expect(existsSync(join(repoRoot, "dist"))).toBe(false);
  });

  it("leaves no containers, images or stray files", () => {
    expect(leftoverDockerObjects(BUILD_LABEL)).toEqual([]);
    const after = strayPaths(["dist/"]).filter((p) => !before.includes(p));
    expect(after).toEqual([]);
  });
});
