// DUB-5 AC9 (and AC1, AC2, AC5 from the browser's side): the WebAssembly
// player core with the browser adapter joins a real relay, next to a real host.
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { wasmPlayer, type MakeCore } from "../../client/ui/src/adapters/wasm";
import type { PlayerPort, PlayerView } from "../../client/ui/src/ports";
import { repoRoot, run } from "./helpers";

const RELAY = "ws://127.0.0.1:17901";
const exe = (name: string) => join(repoRoot, "target", "debug", process.platform === "win32" ? `${name}.exe` : name);
const children: ChildProcess[] = [];

function start(name: string, args: string[], env: Record<string, string> = {}) {
  const child = spawn(exe(name), args, { env: { ...process.env, ...env } });
  children.push(child);
  let out = "";
  child.stdout!.on("data", (d) => (out += d));
  const wait = (re: RegExp, ms = 10_000) =>
    new Promise<RegExpMatchArray>((done, fail) => {
      const t0 = Date.now();
      const check = () => {
        const m = out.match(re);
        if (m) return done(m);
        if (Date.now() - t0 > ms) return fail(new Error(`no ${re} in:\n${out}`));
        setTimeout(check, 50);
      };
      check();
    });
  return { child, wait };
}

function until(p: PlayerPort, ok: (v: PlayerView) => boolean, ms = 10_000) {
  return new Promise<PlayerView>((done, fail) => {
    let last: PlayerView | null = null;
    const t = setTimeout(() => fail(new Error(`timed out; last view ${JSON.stringify(last)}`)), ms);
    const stop = p.subscribe((v) => {
      last = v;
      if (ok(v)) {
        clearTimeout(t);
        queueMicrotask(() => stop());
        done(v);
      }
    });
  });
}

let make: MakeCore;

beforeAll(async () => {
  // Same steps as `pnpm --filter @letsdubit/web wasm` (spawning pnpm needs a shell on Windows).
  const dir = join(repoRoot, "client", "web", "src", "wasm");
  const steps: [string, string[]][] = [
    ["cargo", ["build", "-p", "letsdubit-wasm", "--release", "--locked", "--target", "wasm32-unknown-unknown"]],
    ["wasm-bindgen", ["--target", "web", "--out-dir", dir, join(repoRoot, "target/wasm32-unknown-unknown/release/letsdubit_wasm.wasm")]],
    ["cargo", ["build", "-p", "letsdubit-relay", "-p", "letsdubit-bot"]],
  ];
  for (const [cmd, args] of steps) {
    const r = run(cmd, args);
    expect(r.code, r.out).toBe(0);
  }
  const pkg = await import(pathToFileURL(join(dir, "letsdubit_wasm.js")).href);
  pkg.initSync({ module: readFileSync(join(dir, "letsdubit_wasm_bg.wasm")) });
  make = (relay, code, name, key, last) => new pkg.PlayerClient(relay, code, name, key, last);
  await start("letsdubit-relay", [], { LETSDUBIT_RELAY_LISTEN: "127.0.0.1:17901" }).wait(/listening/);
});

afterAll(() => {
  for (const c of children) c.kill();
});

describe("browser player (WebAssembly) against a real relay", () => {
  it("joins, is seen by the host, and learns when the party ends", async () => {
    const host = start("letsdubit-bot", ["host", RELAY, "Jakub"]);
    const [, code] = await host.wait(/code (\w{3}-\d{3})/);

    const ola = wasmPlayer(make, RELAY);
    await ola.join(code, "Ola");
    const v = await until(ola, (v) => v.status === "joined" && v.people.some((p) => p.name === "Ola"));
    expect(v.hostName).toBe("Jakub");
    expect(v.people.find((p) => p.peer === v.me)?.device).toBe("browser");
    await host.wait(/people Ola:browser:connected/);

    const copy = wasmPlayer(make, RELAY);
    await copy.join(code.toLowerCase(), "OLA");
    expect((await until(copy, (v) => v.status === "refused")).error).toBe("name_taken");

    const lost = wasmPlayer(make, RELAY);
    await lost.join("ZZZ-999", "Sam");
    expect((await until(lost, (v) => v.status === "refused")).error).toBe("no_such_lobby");

    host.child.stdin!.end();
    expect((await until(ola, (v) => v.status === "ended")).ended).toBe("lobby_closed");
  });

  // DUB-216: a phone that dropped the page was "name_taken" until the relay noticed.
  it("a page opened again takes its player's place at once; another one can't", async () => {
    const tab = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => tab.set(k, v) });
    const host = start("letsdubit-bot", ["host", RELAY, "Jakub"]);
    const [, code] = await host.wait(/code (\w{3}-\d{3})/);
    const before = wasmPlayer(make, RELAY);
    await before.join(code, "Ola");
    const was = await until(before, (v) => v.status === "joined");
    const after = wasmPlayer(make, RELAY);
    await after.join(code, "Ola");
    const now = await until(after, (v) => v.status === "joined" || v.status === "refused");
    expect([now.status, now.me]).toEqual(["joined", was.me]);
    tab.clear();
    const other = wasmPlayer(make, RELAY);
    await other.join(code, "Ola");
    expect((await until(other, (v) => v.status === "refused")).error).toBe("name_taken");
    host.child.stdin!.end();
    vi.unstubAllGlobals();
  });

  it("says when the relay cannot be reached", async () => {
    const p = wasmPlayer(make, "ws://127.0.0.1:9");
    await p.join("KXR-428", "Ola");
    await until(p, (v) => v.status === "unreachable");
  });
});
