// Runs yt-dlp, Deno, FFmpeg and ffprobe out of a built macOS app (DUB-90), given the folder with the .app:
// signing can stop them from starting. The app has them only for the processor of this Mac (DUB-198).
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const folder = process.argv[2];
const app = readdirSync(folder).find((f) => f.endsWith(".app"));
if (!app) throw new Error(`No .app in ${folder}`);
const programs = join(folder, app, "Contents", "MacOS");
// Finder's PATH: nothing from Homebrew.
const env = { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", HOME: process.env.HOME, TMPDIR: process.env.TMPDIR };
const run = (name, ...args) => execFileSync(join(programs, name), args, { encoding: "utf8", env });

const arch = process.arch === "arm64" ? "arm64" : "x86_64";
const archsOf = (file) => execFileSync("lipo", ["-archs", file], { encoding: "utf8" }).trim();
for (const name of readdirSync(programs)) {
  const archs = archsOf(join(programs, name));
  // yt-dlp is published as one file for both.
  if (name === "yt-dlp" ? !archs.includes(arch) : archs !== arch) throw new Error(`${name} is for ${archs}, not ${arch}`);
}
console.log("yt-dlp", run("yt-dlp", "--version").trim());
// Enough turns for Deno to compile the loop as it runs.
console.log("deno", run("deno", "eval", "let n = 0; for (let i = 0; i < 1e8; i++) n += i % 7; console.log(Deno.version.deno, n)").trim());
// Splits voices from music on the GPU, on Apple Silicon only (DUB-111). Signed with the app, or macOS doesn't open it.
const runtime = join(folder, app, "Contents", "Frameworks", "libonnxruntime.dylib");
if (existsSync(runtime) !== (arch === "arm64")) throw new Error(`libonnxruntime.dylib ${arch === "arm64" ? "is missing" : "is in the Intel app"}`);
if (arch === "arm64") {
  execFileSync("codesign", ["--verify", "--strict", runtime]);
  const archs = archsOf(runtime);
  if (archs !== arch) throw new Error(`libonnxruntime.dylib is for ${archs}`);
}
if (!run("ffmpeg", "-hide_banner", "-encoders").includes("libx264")) throw new Error("ffmpeg has no libx264");
console.log(run("ffprobe", "-version").split("\n")[0]);
