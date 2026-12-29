// DUB-34: the Desktop release workflow publishes the desktop app on every push to main or dev that passes CI,
// with that branch's server as the default Online relay.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse } from "yaml";
// @ts-expect-error: a plain .mjs script, run by node in the workflow
import { problem } from "../../scripts/check-speech-build.mjs";

const root = resolve(__dirname, "../..");
const read = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), "utf8") : "");
const workflow = () => (parse(read(".github/workflows/desktop-release.yml")) ?? {}) as Record<string, any>;
const build = () => workflow().jobs?.build ?? {};
const release = () => workflow().jobs?.release ?? {};
const platforms = (): any[] => build().strategy?.matrix?.include ?? [];
const platform = (os: RegExp) => platforms().find((p) => os.test(String(p.os))) ?? {};
const steps = (job: any): any[] => job.steps ?? [];
const runs = (job: any) => steps(job).map((s) => String(s.run ?? "")).join("\n");

const FILES = [
  "letsdubit-windows-x64-setup.exe",
  "letsdubit-macos-apple-silicon.dmg",
  "letsdubit-macos-intel.dmg",
  "letsdubit-linux-x86_64.AppImage",
  "letsdubit-linux-amd64.deb",
];

describe("Desktop release workflow", () => {
  // AC1
  it("follows CI on main and dev", () => {
    expect(workflow().on?.workflow_run).toEqual({ workflows: ["CI"], types: ["completed"], branches: ["main", "dev"] });
  });

  it("builds only for successful CI runs of pushes to main or dev in this repository", () => {
    const cond = String(build().if ?? "");
    expect(cond).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(cond).toContain("github.event.workflow_run.event == 'push'");
    expect(cond).toContain("github.event.workflow_run.head_repository.full_name == github.repository");
    expect(cond).toContain(`contains(fromJSON('["main", "dev"]'), github.event.workflow_run.head_branch)`);
    expect(cond).toContain(`contains(fromJSON('["main", "dev"]'), github.ref_name)`);
  });

  it("builds on Windows, macOS and Linux runners, at the commit CI checked", () => {
    expect(platforms().map((p) => p.os).sort()).toEqual(["macos-15-intel", "macos-latest", "ubuntu-22.04", "windows-latest"]);
    const checkout = steps(build()).find((s) => String(s.uses).startsWith("actions/checkout"));
    expect(checkout?.with?.ref).toBe("${{ env.SHA }}");
  });

  it("queues runs per branch instead of cancelling them, so the newest push publishes last", () => {
    expect(workflow().concurrency).toMatchObject({
      group: "desktop-release-${{ github.event.workflow_run.head_branch || github.ref_name }}",
      "cancel-in-progress": false,
    });
  });

  // AC2
  it("bundles yt-dlp, Deno and FFmpeg on Windows through the desktop build script", () => {
    expect(platform(/windows/).build).toMatch(/^pnpm --filter @letsdubit\/desktop run build --bundles nsis( |$)/);
    const script = JSON.parse(read("client/desktop/package.json")).scripts.build;
    expect(script).toContain("sidecars.mjs");
    expect(script).toContain("tauri.sidecars.json");
  });

  // AC3
  // DUB-198: one file for both had everything twice (267 MB). Each is built on a Mac of its own kind.
  it("builds an ad-hoc signed dmg for Apple Silicon and one for Intel", () => {
    for (const [os, file] of [["macos-latest", "apple-silicon"], ["macos-15-intel", "intel"]] as const) {
      const mac = platforms().find((p) => p.os === os) ?? {};
      expect(mac.build).toContain("--bundles app,dmg");
      expect(mac.files).toBe(`target/release/bundle/dmg/*.dmg=letsdubit-macos-${file}.dmg`);
    }
    for (const p of [".github/workflows/desktop-release.yml", "scripts/sidecars.mjs", "scripts/updater.mjs", "README.md", "docs/development.md"]) {
      expect(read(p), p).not.toMatch(/universal/i);
    }
    const sign = steps(build()).find((s) => s.env?.APPLE_SIGNING_IDENTITY !== undefined);
    expect(sign?.env?.APPLE_SIGNING_IDENTITY).toBe("-");
  });

  // Regression, 18 Dec: the macOS build failed in whisper.cpp ("'path' is unavailable: introduced in
  // macOS 10.15") because Tauri builds for macOS 10.13 unless the config says otherwise.
  it("targets macOS 11 or newer, which whisper.cpp's std::filesystem needs", () => {
    const conf = JSON.parse(read("client/desktop/src-tauri/tauri.conf.json"));
    expect(conf.bundle?.macOS?.minimumSystemVersion).toBe("11.0");
  });

  it("builds an AppImage and a deb on Ubuntu 22.04, with Tauri's Linux packages", () => {
    expect(platform(/ubuntu/).build).toContain("--bundles appimage,deb");
    expect(runs(build())).toContain("libwebkit2gtk-4.1-dev");
  });

  it("names each file as the release lists it", () => {
    const names = platforms().flatMap((p) => String(p.files).split(/\s+/).filter(Boolean).map((f) => f.split("=")[1]));
    expect(names.sort()).toEqual([...FILES].sort());
  });

  // AC4
  it("publishes only after every build passed: main replaces desktop-latest (Latest), dev the pre-release desktop-dev", () => {
    expect(release().needs).toBe("build");
    // Reads the merged pull request for What's new (DUB-146).
    expect(workflow().permissions).toEqual({ contents: "write", "pull-requests": "read" });
    const run = runs(release());
    expect(run).toMatch(/if \[ "\$BRANCH" = main \]; then\s+tag=desktop-latest;/);
    expect(run).toMatch(/else\s+tag=desktop-dev;/);
    // The script replaces the old one, and only once the new one is complete (DUB-170, publish-release.test.ts).
    expect(run).toContain('TAG="$tag" TITLE="$title" NOTES="$notes" node scripts/publish-release.mjs dist');
    expect(run).not.toContain("gh release");
  });

  it("bakes in the branch's server: play.letsdubit.pl for main, dev.letsdubit.pl for dev", () => {
    const server = "${{ (github.event.workflow_run.head_branch || github.ref_name) == 'main' && 'play.letsdubit.pl' || 'dev.letsdubit.pl' }}";
    expect(build().env?.LETSDUBIT_RELAY_URL).toBe(`wss://${server}/relay`);
    expect(build().env?.LETSDUBIT_WEB_URL).toBe(`https://${server}`);
    expect(read("client/desktop/src-tauri/src/local_server.rs")).toContain('option_env!("LETSDUBIT_RELAY_URL")');
  });
});

// Jakub, 23 Dec: "on macos, when I paste YouTube link: yt-dlp is missing". Only the Windows app had the programs.
describe("Programs in the macOS app (DUB-90)", () => {
  const macs = () => platforms().filter((p) => /macos/.test(String(p.os)));

  it("ships yt-dlp, Deno and FFmpeg for Apple Silicon and Intel", () => {
    // The desktop build script fetches them for the processor it runs on, and bundles them.
    expect(macs()).toHaveLength(2);
    for (const m of macs()) expect(m.build).toMatch(/^pnpm --filter @letsdubit\/desktop run build --bundles app,dmg /);
    const script = read("scripts/sidecars.mjs");
    for (const s of ["yt-dlp_macos", "aarch64-apple-darwin", "x86_64-apple-darwin"]) expect(script).toContain(s);
  });

  it("signs them so that macOS lets Deno and yt-dlp run", () => {
    const plist = read("client/desktop/src-tauri/Entitlements.plist");
    for (const k of ["allow-jit", "allow-unsigned-executable-memory", "disable-library-validation"]) {
      expect(plist).toMatch(new RegExp(`<key>com\\.apple\\.security\\.cs\\.${k}</key>\\s*<true/>`));
    }
  });

  // DUB-111: without it the app still splits voices, but on the processor.
  it("ships the ONNX Runtime with Core ML, of the version the app has inside", () => {
    expect(JSON.parse(read("client/desktop/src-tauri/tauri.sidecars.json")).bundle.macOS.frameworks).toEqual(["binaries/libonnxruntime.dylib"]);
    const inside = read("client/adapters/sherpa/Cargo.toml").match(/^sherpa-onnx = "(.+)"/m)?.[1];
    expect(read("scripts/sidecars.mjs")).toContain(`const SHERPA = "${inside}";`);
    expect(read("client/desktop/src-tauri/src/main.rs")).toContain('join("../Frameworks")');
    expect(read("scripts/check-mac-programs.mjs")).toContain('"Frameworks", "libonnxruntime.dylib"');
    // Only Apple Silicon uses it.
    expect(JSON.parse(read("client/desktop/src-tauri/tauri.macos-intel.json"))).toEqual({ bundle: { macOS: { frameworks: [] } } });
    expect(platform(/intel/).build).toContain("--config src-tauri/tauri.macos-intel.json");
    expect(platform(/macos-latest/).build).not.toContain("intel");
  });

  it("runs each of them out of the built app before the release", () => {
    const names = steps(build()).map((s) => String(s.name ?? ""));
    const check = names.indexOf("Check that the programs in the macOS app run");
    expect(check).toBeGreaterThan(names.indexOf("Build the installers"));
    expect(check).toBeLessThan(names.indexOf("Collect the files under their release names"));
    expect(steps(build())[check]).toMatchObject({ if: "runner.os == 'macOS'", run: "node scripts/check-mac-programs.mjs target/release/bundle/macos" });
  });

  it("doesn't tell players to run a developer's command", () => {
    expect(read("client/desktop/src-tauri/src/main.rs")).not.toMatch(/Run `pnpm/);
  });
});

describe("sidecars script", () => {
  // Regression, 18 Dec: the first release failed on Windows with EXDEV, because the temp folder (C:)
  // and the checkout (D:) are on different drives and a rename can't cross them.
  it("copies the unpacked programs out of the temp folder instead of renaming them", () => {
    const script = read("scripts/sidecars.mjs");
    expect(script).not.toContain("renameSync(");
    expect(script).toContain("copyFileSync(found, target(name, s.triple))");
  });

  it("lets every platform finish building, so one failure shows the others' results too", () => {
    expect(build().strategy?.["fail-fast"]).toBe(false);
  });
});

describe("Runs on other processors than the one it was built on", () => {
  // Jakub, 20 Dec: "crash when i reinstalled the app and then it tried to post process downloaded youtube video".
  // whisper.cpp tunes itself to the build machine: GitHub's has AVX-512, his i5-12600K doesn't (exception c000001d).
  it("builds whisper.cpp for any processor with AVX2, not for the build machine's own", () => {
    expect(read(".cargo/config.toml")).toMatch(/^GGML_NATIVE = "OFF"\r?$/m);
  });

  it("doesn't take a whisper.cpp built the old way from the cache", () => {
    const key = (job: any) => steps(job).find((s) => String(s.uses ?? "").startsWith("Swatinem/rust-cache"))?.with?.key;
    expect(key(build())).toBe("desktop-release-old-strings");
    expect(key(parse(read(".github/workflows/ci.yml")).jobs.test)).toBe("ci-old-strings");
  });

  // DUB-168, finding 126: videos and sounds didn't play in the Linux app.
  it("ships what plays videos on Linux: inside the AppImage, and beside the .deb without breaking its updates", () => {
    const { appimage, deb } = JSON.parse(read("client/desktop/src-tauri/tauri.linux.conf.json")).bundle.linux;
    expect(appimage.bundleMediaFramework).toBe(true);
    // The app updates itself with dpkg, which fails on a package that depends on one that isn't there.
    expect(deb.recommends).toEqual(["gstreamer1.0-libav"]);
    expect(deb.depends).toBeUndefined();
    // The AppImage gets the plugins of the computer that builds it, and isn't built without patchelf.
    for (const build of [".github/workflows/desktop-release.yml", "deploy/desktop-build/Dockerfile"]) {
      expect(read(build), build).toMatch(/libwebkit2gtk-4\.1-dev[^&]*?gstreamer1\.0-plugins-base gstreamer1\.0-plugins-good gstreamer1\.0-libav patchelf/);
    }
  });

  // DUB-117: the Linux app closed while finding lines. sherpa-onnx's Linux libraries use the old C++ strings.
  it("builds whisper.cpp for Linux with the same C++ strings as sherpa-onnx, in Docker too", () => {
    expect(read(".cargo/config.toml")).toMatch(/^CXXFLAGS_x86_64_unknown_linux_gnu = "-D_GLIBCXX_USE_CXX11_ABI=0"\r?$/m);
    const linux = read("deploy/desktop-build/Dockerfile").split(/^FROM /m).find((s) => s.startsWith("source-linux AS build-linux"));
    expect(linux).toMatch(/^COPY \.cargo \.cargo\r?$/m);
  });

  it("stops the release when whisper.cpp was still built for the build machine", () => {
    const names = steps(build()).map((s) => String(s.name ?? ""));
    const check = names.indexOf("Check that the speech library runs on other processors");
    expect(check).toBeGreaterThan(names.indexOf("Build the installers"));
    expect(check).toBeLessThan(names.indexOf("Collect the files under their release names"));
    expect(steps(build())[check]?.run).toBe("node scripts/check-speech-build.mjs target");
  });

  // Regression, 20 Dec: the check stopped every release. It looked for Cargo's old folder names, and Cargo 1.100
  // (on GitHub) has new ones; on macOS it used a command its bash doesn't have.
  const built = (folder: string, lines: string, platform = "win32") => {
    const target = mkdtempSync(join(tmpdir(), "letsdubit-speech-"));
    if (folder) {
      mkdirSync(join(target, folder), { recursive: true });
      writeFileSync(join(target, folder, "CMakeCache.txt"), lines);
    }
    const found = problem(target, platform);
    rmSync(target, { recursive: true, force: true });
    return found;
  };
  const ANY = "GGML_AVX2:BOOL=ON\r\nGGML_AVX512:BOOL=OFF\r\nGGML_NATIVE:BOOL=OFF\r\n";

  it("finds whisper.cpp in Cargo's old and new folders", () => {
    expect(built("release/build/whisper-rs-sys-05561a7f2c1454e7/out/build", ANY)).toBeNull();
    expect(built("release/build/whisper-rs-sys/05561a7f2c1454e7/out/build", ANY)).toBeNull();
  });

  it("refuses a build for this machine, one that needs AVX-512, and none at all", () => {
    expect(built("release/build/w/out", ANY.replace("NATIVE:BOOL=OFF", "NATIVE:BOOL=ON"))).toMatch(/only for this machine/);
    expect(built("release/build/w/out", ANY.replace("AVX512:BOOL=OFF", "AVX512:BOOL=ON"))).toMatch(/AVX-512/);
    expect(built("release/build/other/out", "CMAKE_BUILD_TYPE:STRING=Release\n")).toMatch(/No whisper\.cpp/);
    expect(built("", "")).toMatch(/No whisper\.cpp/);
  });

  it("refuses a Linux build whose C++ strings clash with sherpa-onnx's (DUB-117)", () => {
    const old = `CMAKE_CXX_FLAGS:STRING= -ffunction-sections -fPIC -m64 -D_GLIBCXX_USE_CXX11_ABI=0\n${ANY}`;
    expect(built("release/build/w/out", old, "linux")).toBeNull();
    expect(built("release/build/w/out", old.replace("ABI=0", "ABI=1"), "linux")).toMatch(/clashes with sherpa-onnx/);
    expect(built("release/build/w/out", ANY, "linux")).toMatch(/clashes with sherpa-onnx/);
  });
});

describe("README", () => {
  // AC5
  it("says where to download the app and how to get past SmartScreen and Gatekeeper", () => {
    const readme = read("README.md");
    expect(readme).toContain("releases/latest/download/letsdubit-windows-x64-setup.exe");
    for (const f of FILES) expect(readme).toContain(f);
    expect(readme).toContain("Run anyway");
    expect(readme).toContain("Open Anyway");
  });
});
