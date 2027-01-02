// DUB-168: findings 126, 127 and 148 of the tests of 24 December, all on Linux. Jakub, 26 Dec: "give me next batch".
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserMic } from "../../client/ui/src/adapters/browser";
import { freshSrc, tauriPlatform } from "../../client/ui/src/adapters/tauri";

const LINUX = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0";
const TAKE = "/home/ola/letsdubit/take-1.wav";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("126. The address of a file that was written again", () => {
  const on = (agent: string) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
    vi.stubGlobal("__TAURI_INTERNALS__", { invoke: async () => TAKE, convertFileSrc: (path: string) => `asset://localhost/${encodeURIComponent(path)}` });
  };
  /** The file Linux's player opens: everything after the host is its name. */
  const opened = (url: string) => decodeURIComponent(url.replace("asset://localhost", ""));

  it("is another one each time on Linux, and still names the file there", () => {
    on(LINUX);
    const urls = Array.from({ length: 150 }, () => freshSrc()(TAKE));
    expect(new Set(urls).size).toBe(150);
    for (const u of urls) expect(opened(u)).toMatch(new RegExp(`^/+${TAKE.slice(1)}$`));
  });

  it("never gets too long for Linux", () => {
    on(LINUX);
    for (let i = 0; i < 1000; i++) expect(opened(freshSrc()(TAKE)).length).toBeLessThan(TAKE.length + 210);
  });

  it("is what the pages get, and they add nothing to it", async () => {
    on(LINUX);
    const { projects, exporter, videos, takes } = tauriPlatform();
    for (const url of [() => projects!.videoUrl("p"), () => exporter!.preview!("f"), () => videos!.url("f"), () => takes!.audioUrl("p", "l", 1)]) {
      const [a, b] = [await url(), await url()];
      expect(a).not.toBe(b);
      expect(opened(b!)).toMatch(new RegExp(`^/+${TAKE.slice(1)}$`));
    }
    const pages = resolve(__dirname, "../../client/ui/src/features");
    for (const f of readdirSync(pages, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f))) {
      expect(readFileSync(resolve(pages, f), "utf8"), f).not.toMatch(/includes\("\?"\)|[?&][vt]=\$\{/);
    }
  });

  it("has a query on macOS and Windows, as before", () => {
    for (const agent of [MAC, WINDOWS]) {
      on(agent);
      expect(freshSrc()(TAKE)).toMatch(new RegExp(`^asset://localhost/${encodeURIComponent(TAKE)}\\?t=\\d+$`));
    }
  });
});

describe("127. The recorder", () => {
  /** What the microphone hears, as the worklet hands it over. */
  let ears: { onmessage: ((e: { data: { at: number; samples: Float32Array } | null }) => void) | null; postMessage(m: null): void };
  let at = 0;
  let answers = true;
  let decoded: ArrayBuffer[] = [];
  let recorders = 0;
  let loaded: Promise<void> = Promise.resolve();
  const hear = (...samples: number[]) => { ears.onmessage?.({ data: { at, samples: new Float32Array(samples) } }); at += samples.length; };

  beforeEach(() => {
    at = 0; answers = true; decoded = []; recorders = 0; loaded = Promise.resolve();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
    vi.stubGlobal("AudioContext", class {
      state = "running";
      currentTime = 0;
      sampleRate = 48_000;
      audioWorklet = { addModule: () => loaded };
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createAnalyser() { return { fftSize: 4, getFloatTimeDomainData() {} }; }
      createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
      async decodeAudioData(file: ArrayBuffer) {
        decoded.push(file);
        const samples = new Int16Array(file.slice(44));
        return { length: samples.length, sampleRate: 48_000, numberOfChannels: 1, getChannelData: () => Float32Array.from(samples, (v) => v / 0x7fff) };
      }
    });
    vi.stubGlobal("AudioWorkletNode", class {
      port = (ears = { onmessage: null, postMessage() { if (answers) setTimeout(() => this.onmessage?.({ data: null }), 0); } });
    });
    vi.stubGlobal("MediaRecorder", class {
      state = "inactive";
      constructor() { recorders++; }
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; setTimeout(() => (this as unknown as { onstop(): void }).onstop(), 0); }
    });
    // jsdom's Blob has no arrayBuffer().
    vi.stubGlobal("Blob", class extends Blob {
      arrayBuffer() { return new Promise<ArrayBuffer>((done) => { const r = new FileReader(); r.onload = () => done(r.result as ArrayBuffer); r.readAsArrayBuffer(this); }); }
    });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:test", revokeObjectURL() {} }));
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }), enumerateDevices: async () => [] } });
  });
  const on = (agent: string) => { vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent); };
  const rounded = (r: { samples: Float32Array }) => [...r.samples].map((v) => Math.round(v * 100) / 100);

  it("on Linux is Web Audio: everything heard from start to stop is in the take, with the last of it", async () => {
    on(LINUX);
    const mic = browserMic();
    await mic.open(null, () => {});
    hear(0.9);
    mic.startRecording();
    hear(0.1, 0.2);
    hear(-0.3);
    const take = mic.stopTake();
    hear(0.4);
    expect(rounded(await take)).toEqual([0.1, 0.2, -0.3, 0.4]);
    mic.startRecording();
    hear(0.5);
    expect(rounded(await mic.stopTake())).toEqual([0.5]);
    mic.close();
    expect(recorders).toBe(0);
  });

  it("on Linux keeps what it has when the microphone goes away, and is empty when nothing came", async () => {
    on(LINUX);
    answers = false;
    const mic = browserMic();
    await mic.open(null, () => {});
    mic.startRecording();
    hear(0.1);
    expect(rounded(await mic.stopTake())).toEqual([0.1]);
    mic.startRecording();
    expect((await mic.stopTake()).samples).toHaveLength(0);
    mic.close();
  });

  it("on Linux begins once the microphone is ready to be recorded", async () => {
    on(LINUX);
    let ready = () => {};
    loaded = new Promise((r) => { ready = r; });
    const mic = browserMic();
    const open = mic.open(null, () => {});
    await new Promise((r) => setTimeout(r, 0));
    mic.startRecording();
    ready();
    await open;
    hear(0.6);
    expect(rounded(await mic.stopTake())).toEqual([0.6]);
    expect(recorders).toBe(0);
    mic.close();
  });

  // DUB-213: the browsers' own recorder leaves out the time a microphone gives nothing, and the rest comes too early.
  it("is Web Audio everywhere, and the browser's own only where that can't be", async () => {
    for (const agent of [MAC, WINDOWS, "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0", "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36"]) {
      on(agent);
      for (const can of [true, false]) {
        recorders = 0;
        loaded = can ? Promise.resolve() : Promise.reject(new Error("no worklets"));
        loaded.catch(() => {});
        const mic = browserMic();
        await mic.open(null, () => {});
        mic.startRecording();
        expect(recorders, agent).toBe(can ? 0 : 1);
        await mic.stopTake();
        mic.close();
      }
    }
  });
});

describe("148. Paste", () => {
  it("doesn't read the clipboard in the window's own thread on Linux: that waits for the window", () => {
    const main = readFileSync(resolve(__dirname, "../../client/desktop/src-tauri/src/main.rs"), "utf8");
    expect(main).toMatch(/#\[cfg_attr\(target_os = "linux", tauri::command\(async\)\)\]\n#\[cfg_attr\(not\(target_os = "linux"\), tauri::command\)\]\nfn clipboard_text\(/);
  });
});
