// DUB-108. Jakub, 23 Dec: "the test microphone output plays only on one side of the speaker. it should use both left
// and right channel by default".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserMic } from "../../client/ui/src/adapters/browser";

interface Node { channelCount?: number; channelCountMode?: string; channelInterpretation?: string; to: unknown[]; connect(n: unknown): void; disconnect(n?: unknown): void }
const node = (): Node => ({
  to: [],
  connect(n) { this.to.push(n); },
  disconnect(n) { this.to = n ? this.to.filter((x) => x !== n) : []; },
});

let source: Node;
let played: Blob[] = [];
let unreadable = false;
const RECORDED = "as the browser recorded it";

const bytes = (b: Blob) => new Promise<ArrayBuffer>((done) => { const r = new FileReader(); r.onload = () => done(r.result as ArrayBuffer); r.readAsArrayBuffer(b); });

beforeEach(() => {
  played = []; unreadable = false;
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
  vi.stubGlobal("AudioContext", class {
    state = "running";
    destination = "speakers";
    sampleRate = 48_000;
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createAnalyser() { return { fftSize: 4, getFloatTimeDomainData() {} }; }
    createGain() { return node(); }
    createMediaStreamSource() { return (source = node()); }
    // The voice is on the left only, as from an audio interface's first input.
    async decodeAudioData() {
      if (unreadable) throw new DOMException("no", "EncodingError");
      return { length: 2, sampleRate: 48_000, numberOfChannels: 2, getChannelData: (c: number) => new Float32Array(c ? [0, 0] : [0.5, -0.5]) };
    }
  });
  vi.stubGlobal("MediaRecorder", class {
    state = "inactive";
    mimeType = "audio/mp4";
    ondataavailable: ((e: { data: string }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; setTimeout(() => { this.ondataavailable?.({ data: RECORDED }); this.onstop?.(); }, 0); }
  });
  // jsdom's Blob has no arrayBuffer().
  vi.stubGlobal("Blob", class extends Blob { arrayBuffer() { return bytes(this); } });
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => { if (b.type !== "text/javascript") played.push(b); return "blob:test"; } }));
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }), enumerateDevices: async () => [] },
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const record = async () => {
  const mic = browserMic();
  await mic.open(null, () => {});
  mic.startRecording();
  const clip = await mic.stopRecording();
  mic.close();
  return clip;
};

describe("The microphone test plays on both speakers (DUB-108)", () => {
  it("plays a recording with the voice on one side as one channel", async () => {
    expect((await record()).seconds).toBeGreaterThan(0);
    const wav = new DataView(await bytes(played[0]));
    expect(played[0].type).toBe("audio/wav");
    expect(wav.getUint16(22, true)).toBe(1);
    expect([wav.getInt16(44, true), wav.getInt16(46, true)].map((v) => +(v / 0x7fff).toFixed(2))).toEqual([0.25, -0.25]);
  });

  it("still plays a recording it can't read, as it came", async () => {
    unreadable = true;
    await record();
    expect(new TextDecoder().decode(await bytes(played[0]))).toBe(RECORDED);
  });

  it("Hear myself goes to the speakers as one channel, once, and stops", async () => {
    const mic = browserMic();
    await mic.open(null, () => {});
    const meter = source.to[0];
    mic.monitor(true);
    mic.monitor(true);
    const heard = source.to.filter((n) => n !== meter) as Node[];
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({ channelCount: 1, channelCountMode: "explicit", channelInterpretation: "speakers", to: ["speakers"] });
    mic.monitor(false);
    expect(source.to).toEqual([meter]);
    mic.close();
  });
});
