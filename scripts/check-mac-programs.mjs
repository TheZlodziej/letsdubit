// Runs yt-dlp, Deno, FFmpeg and ffprobe out of a built macOS app (DUB-90), given the folder with the .app:
// signing can stop them from starting, and one built for only one processor fails on the other.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const folder = process.argv[2];
const app = readdirSync(folder).find((f) => f.endsWith(".app"));
if (!app) throw new Error(`No .app in ${folder}`);
const programs = join(folder, app, "Contents", "MacOS");
// Finder's PATH: nothing from Homebrew.
const env = { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", HOME: process.env.HOME, TMPDIR: process.env.TMPDIR };
const run = (name, ...args) => execFileSync(join(programs, name), args, { encoding: "utf8", env });

for (const name of ["yt-dlp", "deno", "ffmpeg", "ffprobe"]) {
  const archs = execFileSync("lipo", ["-archs", join(programs, name)], { encoding: "utf8" });
  if (!archs.includes("arm64") || !archs.includes("x86_64")) throw new Error(`${name} is only for ${archs}`);
}
console.log("yt-dlp", run("yt-dlp", "--version").trim());
// Enough turns for Deno to compile the loop as it runs.
console.log("deno", run("deno", "eval", "let n = 0; for (let i = 0; i < 1e8; i++) n += i % 7; console.log(Deno.version.deno, n)").trim());
// Splits voices from music on the GPU (DUB-111). Signed with the app, or macOS doesn't open it.
const runtime = join(folder, app, "Contents", "Frameworks", "libonnxruntime.dylib");
execFileSync("codesign", ["--verify", "--strict", runtime]);
const archs = execFileSync("lipo", ["-archs", runtime], { encoding: "utf8" }).trim();
if (archs !== "arm64") throw new Error(`libonnxruntime.dylib is for ${archs}`);
if (!run("ffmpeg", "-hide_banner", "-encoders").includes("libx264")) throw new Error("ffmpeg has no libx264");
console.log(run("ffprobe", "-version").split("\n")[0]);
