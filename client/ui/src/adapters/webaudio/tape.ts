// Records a microphone with Web Audio alone. The browser's own recorder leaves out the time a microphone gives nothing, so
// what is said after it comes too early (DUB-213), and Linux's web view has none (DUB-168).
import type { Recording } from "../../ports";

/** A recording that goes on until it's stopped. */
export interface Recorder {
  recording(): boolean;
  /** Goes on for `tailMs` first. */
  stop(tailMs?: number): void;
}

/** Starts one; its sound comes, once, after it stopped. `since`: a moment on the page's clock (`performance.now()`) the
 *  recording goes back to, as far as it can. */
export type Record = (done: (sound: Recording | Blob) => void, since?: number) => Recorder;

/** What was heard, from this frame of the audio's clock on. */
export interface Part { at: number; samples: Float32Array }

/** Runs beside the page, so a busy page loses no sound. It answers a message once everything before it is sent. */
const WORKLET = `registerProcessor("tape", class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(1024);
    this.n = 0;
    this.port.onmessage = () => { this.send(); this.port.postMessage(null); };
  }
  send() {
    if (this.n) this.port.postMessage({ at: this.at, samples: this.samples.slice(0, this.n) });
    this.n = 0;
  }
  process([input]) {
    if (!this.n) this.at = currentFrame;
    for (let i = 0; i < 128; i++) {
      let v = 0;
      for (const channel of input) v += channel[i] / input.length;
      this.samples[this.n++] = v;
    }
    if (this.n === this.samples.length) this.send();
    return true;
  }
})`;

/** How long the last sound can take to arrive. None comes once the audio is closed. */
const LAST_MS = 300;
/** How much of what was heard is kept for a recording that begins in the past. */
const KEPT_S = 3;
/** How many looks at the audio's clock are compared with the page's: about a second of them. */
const LOOKS = 48;

/** Listens to `source`, and records what it hears as one channel. */
export async function webAudioTape(audio: AudioContext, source: AudioNode): Promise<Record> {
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
  try {
    await audio.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const ears = new AudioWorkletNode(audio, "tape", { numberOfOutputs: 0 });
  source.connect(ears);
  const rate = audio.sampleRate;
  // Where the audio's clock began, on the page's. A look can be late, never early: the earliest of the last ones is right.
  let looks: number[] = [];
  const look = () => { looks = [...looks.slice(1 - LOOKS), performance.now() - audio.currentTime * 1000]; };
  const began = () => Math.min(...looks);

  let heard: Part[] = [];
  let hear: ((part: Part | null) => void) | null = null;
  ears.port.onmessage = ({ data }: MessageEvent<Part | null>) => {
    if (data) look();
    if (hear) return hear(data);
    if (!data) return;
    heard.push(data);
    while (heard.length && heard[0].at < data.at - KEPT_S * rate) heard.shift();
  };
  return (done, since) => {
    look();
    const from = since === undefined ? null : Math.round(((since - began()) * rate) / 1000);
    const wanted = (p: Part) => from !== null && p.at + p.samples.length > from;
    const parts = heard.filter(wanted);
    heard = [];
    let on = true;
    let late: ReturnType<typeof setTimeout>;
    const mine = (hear = (part) => { if (part) { if (from === null || wanted(part)) parts.push(part); } else if (!on) end(); });
    function end() {
      if (hear !== mine) return;
      hear = null;
      clearTimeout(late);
      if (!parts.length) return done({ rate, samples: new Float32Array(0) });
      const last = parts.at(-1)!;
      const first = Math.max(from ?? 0, parts[0].at);
      // Each where it was heard: what is missing in between stays silent.
      const samples = new Float32Array(last.at + last.samples.length - first);
      for (const p of parts) samples.set(p.samples.subarray(Math.max(0, first - p.at)), Math.max(0, p.at - first));
      done({ rate, samples, fromMs: began() + (first * 1000) / rate });
    }
    return {
      recording: () => on,
      stop(tailMs = 0) {
        on = false;
        late = setTimeout(end, tailMs + LAST_MS);
        if (tailMs) setTimeout(() => ears.port.postMessage(null), tailMs);
        else ears.port.postMessage(null);
      },
    };
  };
}
