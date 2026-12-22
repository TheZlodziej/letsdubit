// A player's takes in a party (DUB-12): kept in memory; a kept take goes to the host.
import type { LineTake, Recording, TakeState, TakesPort } from "../../ports";
import { matched } from "./loudness";
import { peaks } from "./peaks";

interface Row { state: TakeState; startMs: number | null; offsetMs: number; rec: Recording | null; url: string | null; tries: number; normalize: boolean }

/** 16-bit mono WAV of the recording, to play it back here. */
function wav({ rate, samples }: Recording): Blob {
  const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); data.setUint32(4, 36 + samples.length * 2, true); text(8, "WAVEfmt ");
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true);
  data.setUint32(24, rate, true); data.setUint32(28, rate * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true);
  text(36, "data"); data.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  return new Blob([data.buffer], { type: "audio/wav" });
}

/** How loud the original voice of a line is; null when it's silent or can't be read. */
type LoudnessOf = (line: string) => Promise<number | null>;

export class PartyTakes implements TakesPort {
  private loudnessOf: LoudnessOf = async () => null;
  private rows = new Map<string, Row>();
  constructor(private lines: { id: string; startMs: number; endMs: number }[], private send: (line: string, startMs: number, rec: Recording, tries: number, normalize: boolean) => void) {}

  /** The lines this player has clips for, read each time Record opens. */
  setLines(lines: { id: string; startMs: number; endMs: number }[], loudnessOf?: LoudnessOf) {
    this.lines = lines;
    if (loudnessOf) this.loudnessOf = loudnessOf;
  }

  /** The take as the host will make it: at the original voice's loudness with Normalize loudness on (Jakub, 22 Dec:
   *  "normalization seems like its not working"). */
  private async heard(line: string, rec: Recording, normalize: boolean): Promise<Recording> {
    const target = normalize ? await this.loudnessOf(line).catch(() => null) : null;
    return target == null ? rec : matched(rec, target);
  }

  private row(id: string): Row {
    let r = this.rows.get(id);
    if (!r) { r = { state: "todo", startMs: null, offsetMs: 0, rec: null, url: null, tries: 0, normalize: true }; this.rows.set(id, r); }
    return r;
  }

  private all(): LineTake[] {
    return [...this.lines].sort((a, b) => a.startMs - b.startMs).map((l) => {
      const r = this.row(l.id);
      return { line: l.id, state: r.state, startMs: r.startMs, offsetMs: r.offsetMs, normalized: r.rec ? r.normalize : undefined };
    });
  }

  async list() { return this.all(); }

  async save(_project: string, line: string, startMs: number, rec: Recording, normalize = true) {
    const r = this.row(line);
    if (r.url) URL.revokeObjectURL?.(r.url);
    // Every recording counts, for the stats at the end (DUB-36).
    Object.assign(r, { state: "recorded", startMs, offsetMs: 0, rec, url: null, tries: r.tries + 1, normalize });
    return this.all();
  }

  /** The host is sent the recording as it was made, and turns it to the voice's loudness when it's kept (DUB-64); a kept take goes again on the next keep. */
  async normalize(_project: string, line: string, on: boolean) {
    const r = this.row(line);
    if (!r.rec) throw new Error("Record the line first");
    r.normalize = on;
    if (r.url) URL.revokeObjectURL?.(r.url);
    r.url = null;
    if (r.state === "kept") r.state = "recorded";
    return this.all();
  }

  async keep(_project: string, line: string) {
    const r = this.row(line);
    if (r.rec && r.startMs != null) {
      r.state = "kept";
      this.send(line, Math.max(0, r.startMs + r.offsetMs), r.rec, r.tries, r.normalize);
    }
    return this.all();
  }

  async move(_project: string, line: string, offsetMs: number) {
    const r = this.row(line);
    r.offsetMs = offsetMs;
    if (r.state === "kept") r.state = "recorded";
    return this.all();
  }

  async later(_project: string, line: string, on: boolean) {
    const r = this.row(line);
    r.state = on ? "later" : r.rec ? "recorded" : "todo";
    return this.all();
  }

  /** The take's loudness, from the recording kept in memory (DUB-26). */
  async waveform(_project: string, line: string) {
    const r = this.row(line);
    if (!r.rec) throw new Error("Record the line first");
    return peaks(await this.heard(line, r.rec, r.normalize));
  }

  async audioUrl(_project: string, line: string): Promise<string> {
    const r = this.row(line);
    if (!r.rec) throw new Error("No take yet");
    if (r.url) return r.url;
    const { rec, normalize } = r;
    const sound = wav(await this.heard(line, rec, normalize));
    // Recorded again or normalized meanwhile: that one's sound is asked for by itself.
    if (r.rec !== rec || r.normalize !== normalize) return this.audioUrl(_project, line);
    return (r.url ??= URL.createObjectURL(sound));
  }
}
