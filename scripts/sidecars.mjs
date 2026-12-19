// Fetches the programs that ship with the desktop app (DUB-16) into client/desktop/src-tauri/binaries,
// named as Tauri sidecars want them (<name>-<target triple>.exe). Files already there are kept;
// pass --update to fetch them again. Windows x64 only for now.
//   yt-dlp  (public domain)  github.com/yt-dlp/yt-dlp
//   deno    (MIT)            github.com/denoland/deno: yt-dlp needs it for YouTube
//   ffmpeg, ffprobe (LGPL)   github.com/BtbN/FFmpeg-Builds
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, copyFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const TRIPLE = "x86_64-pc-windows-msvc";
if (process.platform !== "win32" || process.arch !== "x64") {
  console.log("sidecars: only Windows x64 is set up; the app uses the programs on PATH elsewhere.");
  process.exit(0);
}
const out = resolve(import.meta.dirname, "../client/desktop/src-tauri/binaries");
const update = process.argv.includes("--update");
const tar = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
mkdirSync(out, { recursive: true });

const SOURCES = [
  { url: "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe", files: { "yt-dlp.exe": "yt-dlp" } },
  { url: `https://github.com/denoland/deno/releases/latest/download/deno-${TRIPLE}.zip`, files: { "deno.exe": "deno" } },
  {
    url: "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip",
    files: { "bin/ffmpeg.exe": "ffmpeg", "bin/ffprobe.exe": "ffprobe" },
  },
];

const target = (name) => join(out, `${name}-${TRIPLE}.exe`);
const mb = (n) => `${(n / 1_000_000).toFixed(1)} MB`;

for (const s of SOURCES) {
  const names = Object.values(s.files);
  if (!update && names.every((n) => existsSync(target(n)))) { console.log(`sidecars: ${names.join(", ")} already here`); continue; }
  const res = await fetch(s.url, { redirect: "follow" });
  if (!res.ok) throw new Error(`sidecars: ${s.url} gave HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  const sha = createHash("sha256").update(body).digest("hex");
  console.log(`sidecars: ${s.url} ${mb(body.length)} sha256 ${sha}`);
  appendFileSync(join(out, "SOURCES.txt"), `${new Date().toISOString()} ${s.url} ${body.length} sha256:${sha}\n`);
  if (s.url.endsWith(".exe")) {
    writeFileSync(target(names[0]), body);
    continue;
  }
  // A zip: unpack in its own empty folder, then take only the programs named.
  const dir = mkdtempSync(join(tmpdir(), "letsdubit-sidecar-"));
  try {
    writeFileSync(join(dir, "a.zip"), body);
    mkdirSync(join(dir, "x"));
    execFileSync(tar, ["-xf", join(dir, "a.zip"), "-C", join(dir, "x")]);
    for (const [inside, name] of Object.entries(s.files)) {
      const found = findFile(join(dir, "x"), inside);
      if (!found) throw new Error(`sidecars: ${inside} isn't in ${s.url}`);
      // Copy, not rename: the temp folder can be on another drive (C: and D: on GitHub runners).
      copyFileSync(found, target(name));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
for (const n of ["yt-dlp", "deno", "ffmpeg", "ffprobe"]) {
  const v = execFileSync(target(n), [n === "yt-dlp" ? "--version" : n === "deno" ? "--version" : "-version"], { encoding: "utf8" }).split("\n")[0];
  console.log(`sidecars: ${n}: ${v.trim()} (${mb(readFileSync(target(n)).length)})`);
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
