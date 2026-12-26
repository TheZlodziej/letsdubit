// Records a microphone with Web Audio alone, for a web view whose MediaRecorder can't (DUB-168).
import { wav } from "../../wav";

/** A recording that goes on until it's stopped. */
export interface Recorder {
  recording(): boolean;
  stop(): void;
}

/** Starts one; its sound comes, once, after it stopped. */
export type Record = (done: (sound: Blob) => void) => Recorder;

/** Runs beside the page, so a busy page loses no sound. It answers a message once everything before it is sent. */
const WORKLET = `registerProcessor("tape", class extends AudioWorkletProcessor {
  constructor() { super(); this.port.onmessage = () => this.port.postMessage(null); }
  process([input]) {
    const one = new Float32Array(input[0]?.length ?? 0);
    for (const channel of input) channel.forEach((v, i) => { one[i] += v / input.length; });
    if (one.length) this.port.postMessage(one, [one.buffer]);
    return true;
  }
})`;

/** How long the last sound can take to arrive. None comes once the audio is closed. */
const LAST_MS = 300;

/** Listens to `source`, and records what it hears as one channel in a WAV file. */
export async function webAudioTape(audio: AudioContext, source: AudioNode): Promise<Record> {
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
  try {
    await audio.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const ears = new AudioWorkletNode(audio, "tape", { numberOfOutputs: 0 });
  source.connect(ears);
  let hear: ((part: Float32Array | null) => void) | null = null;
  ears.port.onmessage = (e: MessageEvent<Float32Array | null>) => hear?.(e.data);
  return (done) => {
    const parts: Float32Array[] = [];
    let on = true;
    let late: ReturnType<typeof setTimeout>;
    const mine = (hear = (part) => { if (part) parts.push(part); else if (!on) end(); });
    function end() {
      if (hear !== mine) return;
      hear = null;
      clearTimeout(late);
      const samples = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of parts) { samples.set(p, at); at += p.length; }
      done(samples.length ? wav({ rate: audio.sampleRate, samples }) : new Blob());
    }
    return {
      recording: () => on,
      stop() {
        on = false;
        late = setTimeout(end, LAST_MS);
        ears.port.postMessage(null);
      },
    };
  };
}
