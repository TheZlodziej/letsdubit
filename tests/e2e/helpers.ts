import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";

export const repoRoot = resolve(__dirname, "../..");

export function run(cmd: string, args: string[], env: Record<string, string> = {}) {
  const r = spawnSync(cmd, args, {
    cwd: repoRoot,
    env: { ...process.env, ...env },
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  return { code: r.status ?? -1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** Paths git sees as untracked or ignored, outside the given prefixes. */
export function strayPaths(allowedPrefixes: string[]): string[] {
  const { out } = run("git", ["status", "--porcelain", "--ignored", "--untracked-files=all"]);
  return out
    .split("\n")
    .filter((l) => l.startsWith("??") || l.startsWith("!!"))
    .map((l) => l.slice(3).trim())
    .filter((p) => !allowedPrefixes.some((a) => p.startsWith(a)));
}

/** Containers and images Docker still holds with our build label. */
export function leftoverDockerObjects(label: string): string[] {
  const containers = run("docker", ["ps", "-a", "-q", "--filter", `label=${label}`]).out.trim();
  const images = run("docker", ["images", "-q", "--filter", `label=${label}`]).out.trim();
  return [containers, images].filter(Boolean);
}

/** Like run, but does not block the test worker during long builds. */
export function runAsync(cmd: string, args: string[]): Promise<{ code: number; out: string }> {
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd: repoRoot, env: process.env });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => done({ code: code ?? -1, out }));
  });
}
