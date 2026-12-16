// Jakub: "are you actually testing the code?" Settings opened to nothing in the
// real app while every UI test passed. This starts the real desktop exe (built
// from this checkout, UI from the dev server as `pnpm dev:desktop` does), with
// a profile saved by an older version, and opens every tab.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { repoRoot, run } from "./helpers";

const windows = process.platform === "win32";
const CDP = 9333;
const UI = "http://localhost:1420";
// Its own target folder, so a running copy of the app does not lock the build.
const target = join(repoRoot, "target", "e2e-desktop");
const children: ChildProcess[] = [];
const scratch = mkdtempSync(join(tmpdir(), "letsdubit-e2e-"));

const up = async (url: string) => fetch(url).then((r) => r.ok, () => false);
async function until<T>(get: () => Promise<T | undefined>, what: string, ms = 60_000): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = await get();
    if (v !== undefined) return v;
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** A tiny Chrome DevTools client for the app's WebView2. */
async function devtools() {
  const pages = await until(async () => {
    const list = await fetch(`http://127.0.0.1:${CDP}/json`).then((r) => r.json(), () => []);
    return list.find((p: { url: string }) => p.url.startsWith(UI)) as { webSocketDebuggerUrl: string } | undefined;
  }, "the app window");
  const ws = new WebSocket(pages.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const waiting = new Map<number, (v: any) => void>();
  const errors: string[] = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id) waiting.get(m.id)?.(m);
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a: any) => a.value ?? a.description).join(" "));
  });
  const send = (method: string, params = {}) => new Promise<any>((done) => {
    waiting.set(++id, done);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async (expression: string) =>
    (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await send("Runtime.enable");
  return { ev, errors, close: () => ws.close() };
}

describe.runIf(windows)("the real desktop app opens every tab", () => {
  beforeAll(async () => {
    const built = run("cargo", ["build", "-q", "-p", "letsdubit-desktop"], { CARGO_TARGET_DIR: target });
    expect(built.code, built.out).toBe(0);
    if (!(await up(UI))) {
      const vite = spawn("pnpm", ["--dir", "client/desktop", "exec", "vite", "--port", "1420", "--strictPort"], { cwd: repoRoot, shell: true });
      children.push(vite);
      await until(async () => ((await up(UI)) ? true : undefined), "the dev server");
    }
    // Saved by an older version: no browser link base.
    const data = join(scratch, "data");
    run("cmd", ["/c", "mkdir", data]);
    writeFileSync(join(data, "profile.json"), JSON.stringify({
      name: "Jakub", relayUrl: "ws://127.0.0.1:1", theme: "dark", installId: "dp-7f3a-91c2-e04b" }));
    children.push(spawn(join(target, "debug", "letsdubit-desktop.exe"), [], { env: {
      ...process.env,
      LETSDUBIT_DATA_DIR: data,
      WEBVIEW2_USER_DATA_FOLDER: join(scratch, "webview"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --mute-audio --use-fake-ui-for-media-stream --use-fake-device-for-media-stream`,
    } }));
  }, 900_000);

  afterAll(() => {
    for (const c of children) {
      if (c.pid) run("taskkill", ["/pid", String(c.pid), "/t", "/f"]);
    }
    rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  });

  it("shows something on every tab, with no errors", async () => {
    const app = await devtools();
    await until(async () => (await app.ev("!!document.querySelector('nav a')")) || undefined, "the sidebar");
    const tabs: string[] = await app.ev("[...document.querySelectorAll('nav a')].map(a => a.textContent.trim()).filter(Boolean)");
    expect(tabs).toEqual(expect.arrayContaining(["Projects", "Dubbed videos", "Host a party", "Join a party", "Settings"]));
    for (const tab of tabs) {
      await app.ev(`[...document.querySelectorAll('nav a')].find(a => a.textContent.trim() === ${JSON.stringify(tab)}).click()`);
      const heading = await until(async () => (await app.ev("document.querySelector('.main h1, .main .phd')?.textContent")) || undefined, `the ${tab} page`, 10_000);
      expect(heading, tab).toBeTruthy();
    }
    await app.ev(`[...document.querySelectorAll('nav a')].find(a => a.textContent.trim() === "Settings").click()`);
    expect(await until(() => app.ev("document.querySelector('#s-web')?.value"), "Browser link base", 10_000)).toBe("http://localhost:8080");
    // Save, then leave: no "Leave without saving?" (Jakub hit it right after saving).
    await app.ev(`(() => { const el = document.querySelector('#s-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Kuba'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await app.ev(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Save').click()`);
    await until(async () => (await app.ev("document.querySelector('footer [role=status]')?.textContent")) === "Saved" || undefined, "Saved", 10_000);
    await app.ev(`[...document.querySelectorAll('nav a')].find(a => a.textContent.trim() === "Projects").click()`);
    expect(await app.ev("!!document.querySelector('[role=alertdialog]')")).toBe(false);
    expect(app.errors).toEqual([]);
    app.close();
  }, 120_000);
});
