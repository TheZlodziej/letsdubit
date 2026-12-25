// In-app updates (DUB-37): the release build's updater config, and the latest.json the app checks on start.
//   node scripts/updater.mjs config <out.json>   env VERSION, PUBKEY, REPO, BRANCH
//   node scripts/updater.mjs manifest <dir>      env VERSION, REPO, BRANCH, WHATS_NEW; reads <dir>/*.sig, writes <dir>/latest.json
//   node scripts/updater.mjs whats-new <pr.md>   prints the What's new section of a pull request's description (DUB-146)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { argv, env, exit } from "node:process";
import { fileURLToPath } from "node:url";

/** The branch's release: main publishes desktop-latest, dev desktop-dev (DUB-34). */
const tag = (branch) => (branch === "main" ? "desktop-latest" : "desktop-dev");
const download = (repo, branch, file) => `https://github.com/${repo}/releases/download/${tag(branch)}/${file}`;

/** Where a build from this branch looks for newer versions. */
export function endpoint(repo, branch) {
  return download(repo, branch, "latest.json");
}

/** Merged over tauri.conf.json at build time. Without the key, only the version: such a build never asks. */
export function releaseConfig({ version, pubkey, repo, branch }) {
  if (!pubkey?.trim()) return { version };
  return {
    version,
    bundle: { createUpdaterArtifacts: true },
    plugins: { updater: { pubkey: pubkey.trim(), endpoints: [endpoint(repo, branch)] } },
  };
}

/** Which release file updates which installs: "os-arch" keys, or "os-arch-installer" where one OS has two. */
const PLATFORMS = [
  ["windows-x86_64", "letsdubit-windows-x64-setup.exe"],
  ["darwin-aarch64", "letsdubit-macos-universal.app.tar.gz"],
  ["darwin-x86_64", "letsdubit-macos-universal.app.tar.gz"],
  ["linux-x86_64", "letsdubit-linux-x86_64.AppImage"],
  ["linux-x86_64-deb", "letsdubit-linux-amd64.deb"],
];

/** latest.json from the signatures (file name + ".sig" → its text); null when nothing was signed. */
export function manifest({ version, repo, branch, sigs, date, notes }) {
  const platforms = {};
  for (const [key, file] of PLATFORMS) {
    const sig = sigs[`${file}.sig`];
    if (sig?.trim()) platforms[key] = { url: download(repo, branch, file), signature: sig.trim() };
  }
  if (!Object.keys(platforms).length) return null;
  return { version, notes, pub_date: date, platforms };
}

/** The What's new section of a pull request's description: up to the next heading, line or signature; "" without one. */
export function whatsNew(description) {
  const lines = description.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6}\s+what['’]s new\s*$/i.test(l));
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^(#{1,6}\s|-{3,}\s*$|🤖 Generated with)/u.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}

if (argv[1] && fileURLToPath(import.meta.url) === argv[1]) {
  const [command, path] = argv.slice(2);
  if (command === "whats-new") {
    console.log(whatsNew(readFileSync(path, "utf8")));
    exit();
  }
  const { VERSION: version, REPO: repo, BRANCH: branch } = env;
  if (!version || !repo || !branch || !path) throw new Error("Needs VERSION, REPO, BRANCH and a path");
  if (command === "config") {
    const config = releaseConfig({ version, pubkey: env.PUBKEY, repo, branch });
    writeFileSync(path, JSON.stringify(config, null, 2));
    console.log(config.plugins ? `Updates on: ${endpoint(repo, branch)}` : "No TAURI_UPDATER_PUBKEY: this build won't look for updates.");
  } else if (command === "manifest") {
    const sigs = Object.fromEntries(readdirSync(path).filter((f) => f.endsWith(".sig")).map((f) => [f, readFileSync(join(path, f), "utf8")]));
    const m = manifest({ version, repo, branch, sigs, date: new Date().toISOString(), notes: env.WHATS_NEW ?? "" });
    if (m) writeFileSync(join(path, "latest.json"), JSON.stringify(m, null, 2));
    console.log(m ? `latest.json: ${version}, ${Object.keys(m.platforms).join(", ")}` : "No signatures: no latest.json.");
  } else {
    throw new Error(`Unknown command ${command}`);
  }
}
