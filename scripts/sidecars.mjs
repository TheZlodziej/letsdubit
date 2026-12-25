// Fetches the programs that ship with the desktop app (DUB-16) into client/desktop/src-tauri/binaries,
// named as Tauri sidecars want them (<name>-<target triple>[.exe]). Files already there are kept;
// pass --update to fetch them again. Windows x64 and macOS (DUB-90); on macOS, --universal fetches them for
// Apple Silicon and Intel and joins the two, as the universal app needs.
//   yt-dlp  (public domain)  github.com/yt-dlp/yt-dlp
//   deno    (MIT)            github.com/denoland/deno: yt-dlp needs it for YouTube
//   ffmpeg, ffprobe          Windows (LGPL): github.com/BtbN/FFmpeg-Builds
//                            macOS (GPL): github.com/jellyfin/jellyfin-ffmpeg
//   libonnxruntime.dylib     (MIT) macOS on Apple Silicon only: ONNX Runtime with Core ML, for splitting voices from
//                            music on the GPU (DUB-111). From github.com/k2-fsa/sherpa-onnx, the same version as
//                            the one inside the app.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, chmodSync, copyFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const WINDOWS = "x86_64-pc-windows-msvc";
const MACS = { arm64: "aarch64-apple-darwin", x64: "x86_64-apple-darwin" };
const UNIVERSAL = "universal-apple-darwin";
const mac = process.platform === "darwin";
if (!mac && (process.platform !== "win32" || process.arch !== "x64")) {
  console.log("sidecars: only Windows x64 and macOS are set up; the app uses the programs on PATH elsewhere.");
  process.exit(0);
}
const universal = mac && process.argv.includes("--universal");
const out = resolve(import.meta.dirname, "../client/desktop/src-tauri/binaries");
const update = process.argv.includes("--update");
// Both read .zip, .tar.xz and .tar.bz2.
const tar = mac ? "/usr/bin/tar" : join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
mkdirSync(out, { recursive: true });

const JELLYFIN = "8.1.3-2";
const macSources = (triple) => [
  // One file for both processors.
  { triple, url: "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos", files: { "yt-dlp_macos": "yt-dlp" } },
  { triple, url: `https://github.com/denoland/deno/releases/latest/download/deno-${triple}.zip`, files: { deno: "deno" } },
  {
    triple,
    url: `https://github.com/jellyfin/jellyfin-ffmpeg/releases/download/v${JELLYFIN}/jellyfin-ffmpeg_${JELLYFIN}_portable_${triple === MACS.arm64 ? "macarm64" : "mac64"}-gpl.tar.xz`,
    files: { ffmpeg: "ffmpeg", ffprobe: "ffprobe" },
  },
];
const SHERPA = "2.0.4";
const GPU_RUNTIME = "libonnxruntime.dylib";
const SOURCES = mac
  ? (universal ? Object.values(MACS) : [MACS[process.arch]]).flatMap(macSources).concat({
      triple: MACS.arm64,
      url: `https://github.com/k2-fsa/sherpa-onnx/releases/download/v${SHERPA}/sherpa-onnx-v${SHERPA}-osx-arm64-shared-lib.tar.bz2`,
      files: { [`lib/${GPU_RUNTIME}`]: GPU_RUNTIME },
    })
  : [
      { triple: WINDOWS, url: "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe", files: { "yt-dlp.exe": "yt-dlp" } },
      { triple: WINDOWS, url: `https://github.com/denoland/deno/releases/latest/download/deno-${WINDOWS}.zip`, files: { "deno.exe": "deno" } },
      {
        triple: WINDOWS,
        url: "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip",
        files: { "bin/ffmpeg.exe": "ffmpeg", "bin/ffprobe.exe": "ffprobe" },
      },
    ];

const target = (name, triple) => join(out, name === GPU_RUNTIME ? name : `${name}-${triple}${mac ? "" : ".exe"}`);
const mb = (n) => `${(n / 1_000_000).toFixed(1)} MB`;

for (const s of SOURCES) {
  const names = Object.values(s.files);
  if (!update && names.every((n) => existsSync(target(n, s.triple)))) { console.log(`sidecars: ${names.join(", ")} for ${s.triple} already here`); continue; }
  const res = await fetch(s.url, { redirect: "follow" });
  if (!res.ok) throw new Error(`sidecars: ${s.url} gave HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  const sha = createHash("sha256").update(body).digest("hex");
  console.log(`sidecars: ${s.url} ${mb(body.length)} sha256 ${sha}`);
  appendFileSync(join(out, "SOURCES.txt"), `${new Date().toISOString()} ${s.url} ${body.length} sha256:${sha}\n`);
  if (!/\.(zip|tar\.(xz|bz2))$/.test(s.url)) {
    writeFileSync(target(names[0], s.triple), body);
    chmodSync(target(names[0], s.triple), 0o755);
    continue;
  }
  // An archive: unpack in its own empty folder, then take only the programs named.
  const dir = mkdtempSync(join(tmpdir(), "letsdubit-sidecar-"));
  try {
    writeFileSync(join(dir, "archive"), body);
    mkdirSync(join(dir, "x"));
    execFileSync(tar, ["-xf", join(dir, "archive"), "-C", join(dir, "x")]);
    for (const [inside, name] of Object.entries(s.files)) {
      const found = findFile(join(dir, "x"), inside);
      if (!found) throw new Error(`sidecars: ${inside} isn't in ${s.url}`);
      // Copy, not rename: the temp folder can be on another drive (C: and D: on GitHub runners).
      copyFileSync(found, target(name, s.triple));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const PROGRAMS = ["yt-dlp", "deno", "ffmpeg", "ffprobe"];
if (universal) {
  for (const n of PROGRAMS) {
    const [arm, intel] = Object.values(MACS).map((t) => target(n, t));
    if (n === "yt-dlp") copyFileSync(arm, target(n, UNIVERSAL));
    else execFileSync("lipo", ["-create", arm, intel, "-output", target(n, UNIVERSAL)]);
  }
}
const own = mac ? MACS[process.arch] : WINDOWS;
for (const n of PROGRAMS) {
  const v = execFileSync(target(n, own), [n === "yt-dlp" ? "--version" : n === "deno" ? "--version" : "-version"], { encoding: "utf8" }).split("\n")[0];
  console.log(`sidecars: ${n}: ${v.trim()} (${mb(readFileSync(target(n, own)).length)})`);
}

/** `inside` ("bin/ffmpeg.exe") anywhere under `root` (zips often wrap everything in one folder). */
function findFile(root, inside) {
  const direct = join(root, inside);
  if (existsSync(direct)) return direct;
  for (const top of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    const p = join(root, top, inside);
    if (existsSync(p)) return p;
  }
  return null;
}
