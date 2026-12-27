// DUB-44: installed desktop apps serve the web Join app from Local server, so every installer bundles
// the built web app as `web/` in its resources, where local_server::web_dir looks for it.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

const root = resolve(__dirname, "../..");
const read = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), "utf8") : "");
const json = (p: string) => JSON.parse(read(p) || "{}");
const WEB_CONFIG = "--config src-tauri/tauri.web.json";
const workflow = () => (parse(read(".github/workflows/desktop-release.yml")) ?? {}) as Record<string, any>;
const build = () => workflow().jobs?.build ?? {};
const platforms = (): any[] => build().strategy?.matrix?.include ?? [];
const steps = (): any[] => build().steps ?? [];
const dockerfile = () => read("deploy/desktop-build/Dockerfile");
const lockedWasmBindgen = () => /name = "wasm-bindgen"\nversion = "([^"]+)"/.exec(read("Cargo.lock"))?.[1];

describe("tauri.web.json", () => {
  // AC1
  it("builds the web app before the desktop frontend", () => {
    const before = String(json("client/desktop/src-tauri/tauri.web.json").build?.beforeBuildCommand ?? "");
    const web = before.indexOf("pnpm --filter @letsdubit/web bundle");
    expect(web).toBe(0);
    expect(before.indexOf("pnpm build:frontend")).toBeGreaterThan(web);
  });

  it("bundles client/web/dist as web, where the local server looks for web/index.html", () => {
    expect(json("client/desktop/src-tauri/tauri.web.json").bundle?.resources).toEqual({ "../../web/dist": "web" });
    expect(read("client/desktop/src-tauri/src/local_server.rs")).toContain('.join("web")');
  });

  // AC4
  it("is not in the base config, so cargo test and tauri dev don't need the web app built", () => {
    expect(json("client/desktop/src-tauri/tauri.conf.json").bundle?.resources).toBeUndefined();
  });
});

describe("Builds that make installers", () => {
  // AC2
  it("the desktop build script (Windows and macOS releases) adds tauri.web.json", () => {
    for (const p of platforms().filter((p) => /windows|macos/.test(p.os))) expect(p.build).toMatch(/^pnpm --filter @letsdubit\/desktop run build /);
    expect(json("client/desktop/package.json").scripts?.build).toContain(WEB_CONFIG);
  });

  it("the Linux release build adds tauri.web.json", () => {
    for (const p of platforms().filter((p) => !/windows|macos/.test(p.os))) expect(p.build).toContain(WEB_CONFIG);
    expect(platforms().length).toBe(4);
  });

  // Tauri merges --config files: an array would be replaced by tauri.web.json's map, dropping THIRD-PARTY.txt.
  it("keeps THIRD-PARTY.txt on Windows: the sidecars config's resources are a map too", () => {
    expect(json("client/desktop/src-tauri/tauri.sidecars.json").bundle?.resources).toEqual({ "THIRD-PARTY.txt": "THIRD-PARTY.txt" });
  });

  // AC3
  it("gives every release runner the WebAssembly target", () => {
    for (const p of platforms()) expect(String(p.targets).split(",")).toContain("wasm32-unknown-unknown");
  });

  it("installs wasm-bindgen-cli at Cargo.lock's wasm-bindgen version before building", () => {
    const version = lockedWasmBindgen();
    expect(version).toBeTruthy();
    const install = steps().findIndex((s) => String(s.with?.tool ?? s.run ?? "").includes(`wasm-bindgen-cli@${version}`));
    const make = steps().findIndex((s) => String(s.run ?? "").includes("matrix.build"));
    expect(install).toBeGreaterThan(-1);
    expect(make).toBeGreaterThan(install);
  });

  // AC5
  it("the Docker builds bundle it too, with the WebAssembly tools", () => {
    const file = dockerfile();
    expect(file.match(new RegExp(WEB_CONFIG.replace(/[.]/g, "\\."), "g"))?.length).toBe(2);
    expect(file.match(/rustup target add [^\n]*wasm32-unknown-unknown/g)?.length).toBe(2);
    expect(file.match(new RegExp(`cargo install [^\\n]*wasm-bindgen-cli --version ${lockedWasmBindgen()}`, "g"))?.length).toBe(2);
    expect(file.match(/pnpm install --frozen-lockfile --filter @letsdubit\/desktop\.\.\. --filter @letsdubit\/web\.\.\./g)?.length).toBe(2);
  });
});
