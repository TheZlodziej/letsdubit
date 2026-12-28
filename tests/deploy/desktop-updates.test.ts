// DUB-37: each desktop release also carries signed update files and a latest.json that the app checks on start.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";
// @ts-expect-error: a plain .mjs script, run by node in the workflow
import * as updater from "../../scripts/updater.mjs";

const root = resolve(__dirname, "../..");
const read = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), "utf8") : "");
const workflow = () => (parse(read(".github/workflows/desktop-release.yml")) ?? {}) as Record<string, any>;
const build = () => workflow().jobs?.build ?? {};
const release = () => workflow().jobs?.release ?? {};
const platforms = (): any[] => build().strategy?.matrix?.include ?? [];
const platform = (os: RegExp) => platforms().find((p) => os.test(String(p.os))) ?? {};
const steps = (job: any): any[] => job.steps ?? [];
const runs = (job: any) => steps(job).map((s) => String(s.run ?? "")).join("\n");
const REPO = "thezlodziej/letsdubit";

describe("Update addresses and the release config (AC1)", () => {
  it("main builds ask desktop-latest, dev builds desktop-dev", () => {
    expect(updater.endpoint(REPO, "main")).toBe(`https://github.com/${REPO}/releases/download/desktop-latest/latest.json`);
    expect(updater.endpoint(REPO, "dev")).toBe(`https://github.com/${REPO}/releases/download/desktop-dev/latest.json`);
  });

  it("with the key: version, updater files, the key and the branch's address", () => {
    expect(updater.releaseConfig({ version: "0.1.58", pubkey: "dW50cnVzdGVk", repo: REPO, branch: "dev" })).toEqual({
      version: "0.1.58",
      bundle: { createUpdaterArtifacts: true },
      plugins: { updater: { pubkey: "dW50cnVzdGVk", endpoints: [`https://github.com/${REPO}/releases/download/desktop-dev/latest.json`] } },
    });
  });

  it("without the key: only the version, so the build never asks for updates", () => {
    expect(updater.releaseConfig({ version: "0.1.58", pubkey: "", repo: REPO, branch: "main" })).toEqual({ version: "0.1.58" });
    expect(updater.releaseConfig({ version: "0.1.58", pubkey: "  ", repo: REPO, branch: "main" })).toEqual({ version: "0.1.58" });
  });

  it("the app ships with the updater but no address or key; only release builds add them", () => {
    const conf = JSON.parse(read("client/desktop/src-tauri/tauri.conf.json"));
    expect(conf.plugins?.updater).toEqual({ pubkey: "", endpoints: [] });
    expect(conf.bundle?.createUpdaterArtifacts).toBeUndefined();
  });
});

describe("latest.json (AC2)", () => {
  const sigs = {
    "letsdubit-windows-x64-setup.exe.sig": "c2lnLXdpbg==",
    "letsdubit-macos-apple-silicon.app.tar.gz.sig": "c2lnLWFybQ==",
    "letsdubit-macos-intel.app.tar.gz.sig": "c2lnLWludGVs",
    "letsdubit-linux-x86_64.AppImage.sig": "c2lnLWFwcGltYWdl",
    "letsdubit-linux-amd64.deb.sig": "c2lnLWRlYg==\n",
  };
  const base = `https://github.com/${REPO}/releases/download/desktop-latest`;

  it("lists every platform with its file on the branch's release and its signature", () => {
    const m = updater.manifest({ version: "0.1.58", repo: REPO, branch: "main", sigs, date: "2026-12-18T23:00:00.000Z", notes: "Built from abc on main." });
    expect(m).toEqual({
      version: "0.1.58",
      notes: "Built from abc on main.",
      pub_date: "2026-12-18T23:00:00.000Z",
      platforms: {
        "windows-x86_64": { url: `${base}/letsdubit-windows-x64-setup.exe`, signature: "c2lnLXdpbg==" },
        "darwin-aarch64": { url: `${base}/letsdubit-macos-apple-silicon.app.tar.gz`, signature: "c2lnLWFybQ==" },
        "darwin-x86_64": { url: `${base}/letsdubit-macos-intel.app.tar.gz`, signature: "c2lnLWludGVs" },
        "linux-x86_64": { url: `${base}/letsdubit-linux-x86_64.AppImage`, signature: "c2lnLWFwcGltYWdl" },
        "linux-x86_64-deb": { url: `${base}/letsdubit-linux-amd64.deb`, signature: "c2lnLWRlYg==" },
      },
    });
  });

  it("leaves out a platform without a signature, and makes nothing without any", () => {
    const m = updater.manifest({ version: "0.1.58", repo: REPO, branch: "dev", sigs: { "letsdubit-linux-x86_64.AppImage.sig": "eA==" }, date: "d", notes: "" });
    expect(Object.keys(m.platforms)).toEqual(["linux-x86_64"]);
    expect(m.platforms["linux-x86_64"].url).toBe(`https://github.com/${REPO}/releases/download/desktop-dev/letsdubit-linux-x86_64.AppImage`);
    expect(updater.manifest({ version: "0.1.58", repo: REPO, branch: "dev", sigs: {}, date: "d", notes: "" })).toBeNull();
  });
});

describe("Desktop release workflow, updates (AC1, AC2)", () => {
  it("versions every run 0.1.<run number>, shared by main and dev so it only goes up", () => {
    expect(workflow().env?.VERSION).toBe("0.1.${{ github.run_number }}");
  });

  it("writes the release config before building, with the key and the branch", () => {
    const step = steps(build()).find((s) => String(s.run ?? "").includes("scripts/updater.mjs config"));
    expect(step?.run).toContain("node scripts/updater.mjs config client/desktop/src-tauri/tauri.release.json");
    expect(step?.env?.PUBKEY).toBe("${{ secrets.TAURI_SIGNING_PRIVATE_KEY != '' && vars.TAURI_UPDATER_PUBKEY || '' }}");
  });

  it("every platform builds with the release config and signs with the updater key", () => {
    for (const p of platforms()) expect(p.build).toContain("--config src-tauri/tauri.release.json");
    const sign = steps(build()).find((s) => s.name === "Build the installers");
    expect(sign?.env?.TAURI_SIGNING_PRIVATE_KEY).toBe("${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}");
    expect(sign?.env?.TAURI_SIGNING_PRIVATE_KEY_PASSWORD).toBe("${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}");
  });

  it("macOS builds the .app too, whose .app.tar.gz is the update", () => {
    for (const os of [/macos-latest/, /macos-15-intel/]) expect(platform(os).build).toContain("--bundles app,dmg");
  });

  it("collects the signed update files under fixed names", () => {
    const names = platforms().flatMap((p) => String(p.updater_files ?? "").split(/\s+/).filter(Boolean).map((f) => f.split("=")[1]));
    expect(names.sort()).toEqual([
      "letsdubit-linux-x86_64.AppImage.sig",
      "letsdubit-macos-apple-silicon.app.tar.gz",
      "letsdubit-macos-apple-silicon.app.tar.gz.sig",
      "letsdubit-macos-intel.app.tar.gz",
      "letsdubit-macos-intel.app.tar.gz.sig",
      "letsdubit-windows-x64-setup.exe.sig",
    ]);
    expect(platform(/windows/).updater_files).toContain("target/release/bundle/nsis/*-setup.exe.sig=");
    expect(platform(/macos/).updater_files).toContain("target/release/bundle/macos/*.app.tar.gz=");
    expect(platform(/ubuntu/).updater_files).toContain("target/release/bundle/appimage/*.AppImage.sig=");
  });

  it("signs the deb itself, which Tauri doesn't make an update file for", () => {
    expect(runs(build())).toContain("tauri signer sign out/letsdubit-linux-amd64.deb");
  });

  it("only collects update files when the key is set, so releases still work before it is", () => {
    const collect = steps(build()).find((s) => String(s.run ?? "").includes("UPDATER_FILES"));
    expect(collect?.env?.SIGNED).toBe("${{ secrets.TAURI_SIGNING_PRIVATE_KEY != '' && vars.TAURI_UPDATER_PUBKEY != '' }}");
    expect(collect?.run).toContain('if [ "$SIGNED" = true ]');
  });

  it("the release job makes latest.json from the signatures and publishes it with the files", () => {
    const run = runs(release());
    expect(run).toContain("node scripts/updater.mjs manifest dist");
    expect(run.indexOf("node scripts/updater.mjs manifest dist")).toBeLessThan(run.indexOf("node scripts/publish-release.mjs dist"));
    expect(steps(release()).some((s) => String(s.uses).startsWith("actions/checkout"))).toBe(true);
    // The signatures go into latest.json; the release holds the files people and the app download.
    expect(run).toContain("rm -f dist/*.sig");
  });
});

describe("Updater plugin stays in the desktop root (AC7)", () => {
  const cargoFiles = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (["node_modules", "target", ".git"].includes(f)) return [];
    return statSync(p).isDirectory() ? cargoFiles(p) : f === "Cargo.toml" ? [p] : [];
  });

  it("only client/desktop depends on tauri-plugin-updater", () => {
    const users = cargoFiles(root).filter((f) => readFileSync(f, "utf8").includes("tauri-plugin-updater"))
      .map((f) => f.slice(root.length + 1).replaceAll("\\", "/"));
    expect(users).toEqual(["client/desktop/src-tauri/Cargo.toml"]);
  });

  it("the UI has no updater package: it reaches updates through the Rust commands", () => {
    expect(read("client/ui/package.json")).not.toContain("plugin-updater");
    expect(read("client/ui/src/adapters/tauri/index.ts")).toContain('invoke<UpdateOffer | null>("update_check")');
  });
});

describe("docs/development.md (DUB-37)", () => {
  it("says how updates work and how to set up the updater key", () => {
    const guide = read("docs/development.md");
    expect(guide).toContain("Update available");
    expect(guide).toContain("tauri signer generate");
    expect(guide).toContain("TAURI_SIGNING_PRIVATE_KEY");
    expect(guide).toContain("TAURI_UPDATER_PUBKEY");
  });
});

describe("The updater key's folder (Jakub, 20 Dec)", () => {
  it("is never in git or in a Docker image", () => {
    expect(read(".gitignore").split(/\r?\n/)).toContain(".keys/");
    expect(read(".dockerignore").split(/\r?\n/)).toContain(".keys");
  });
});

// Regression, Jakub, 20 Dec 03:37: "the update downloaded and crashed". See ffmpeg lib.rs for the behaviour itself.
it("the installer may outlive the app, only once the update is downloaded", () => {
  const source = read("client/desktop/src-tauri/src/updates.rs").replace(/\s+/g, " ");
  expect(source).toMatch(/\.download\(.*let_new_programs_outlive_app\(true\).*\.install\(.*let_new_programs_outlive_app\(false\)/);
});
