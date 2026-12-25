// A player's takes in a party (DUB-12): kept in memory; a kept take goes to the host.
import type { LineTake, Recording, TakeState, TakesPort } from "../../ports";
import { wav } from "../../wav";
import { matched } from "./loudness";
import { peaks } from "./peaks";

interface Take { number: number; startMs: number; offsetMs: number; rec: Recording; url: string | null; normalize: boolean }
/** `tries`: takes recorded for the line; the last one's number. `previous`: the takes to go back to, newest first (DUB-93). */
interface Row { state: TakeState; tries: number; take: Take | null; previous: Take[] }

/** How many takes a line keeps besides its current one, as `PREVIOUS_MAX` in client/core/src/take.rs. */
const PREVIOUS_MAX = 5;

const forget = (t: Take) => { if (t.url) URL.revokeObjectURL?.(t.url); t.url = null; };

/** How loud the original voice of a line is; null when it's silent or can't be read. */
type LoudnessOf = (line: string) => Promise<number | null>;

export class PartyTakes implements TakesPort {
  private loudnessOf: LoudnessOf = async () => null;
  private rows = new Map<string, Row>();
  private atHost = new Set<string>();
  constructor(private lines: { id: string; startMs: number; endMs: number }[], private send: (line: string, startMs: number, rec: Recording, tries: number, normalize: boolean) => void) {}

  /** The lines this player has clips for, read each time Record opens. */
  setLines(lines: { id: string; startMs: number; endMs: number }[], loudnessOf?: LoudnessOf) {
    this.lines = lines;
    if (loudnessOf) this.loudnessOf = loudnessOf;
  }

  /** Lines the host has a kept take of from before this page was loaded (DUB-123): they are kept, though their sound isn't here. */
  setKept(lines: string[]) { this.atHost = new Set(lines); }

  /** The take as the host will make it: at the original voice's loudness with Normalize loudness on (Jakub, 22 Dec:
   *  "normalization seems like its not working"). */
  private async heard(line: string, rec: Recording, normalize: boolean): Promise<Recording> {
    const target = normalize ? await this.loudnessOf(line).catch(() => null) : null;
    return target == null ? rec : matched(rec, target);
  }

  private row(id: string): Row {
    let r = this.rows.get(id);
    if (!r) { r = { state: "todo", tries: 0, take: null, previous: [] }; this.rows.set(id, r); }
    return r;
  }

  private all(): LineTake[] {
    return [...this.lines].sort((a, b) => a.startMs - b.startMs).map((l) => {
      const { state, take, previous } = this.row(l.id);
      return {
        line: l.id, state: state === "todo" && this.atHost.has(l.id) ? "kept" : state, number: take?.number ?? null, startMs: take?.startMs ?? null, offsetMs: take?.offsetMs ?? 0, normalized: take?.normalize,
        previous: previous.map(({ number, startMs, offsetMs }) => ({ number, startMs, offsetMs })),
      };
    });
  }

  /** Makes `take` the line's current one; the one it had becomes a previous one. */
  private put(r: Row, take: Take) {
    if (r.take) r.previous = [...r.previous, r.take].sort((a, b) => b.number - a.number);
    r.take = take;
    r.state = "recorded";
  }

  async list() { return this.all(); }

  async save(_project: string, line: string, startMs: number, rec: Recording, normalize = true) {
    const r = this.row(line);
    const was = r.take;
    // Every recording counts, for the stats at the end (DUB-36).
    r.tries++;
    this.put(r, { number: r.tries, startMs, offsetMs: 0, rec, url: null, normalize });
    if (r.previous.length > PREVIOUS_MAX) {
      // The oldest goes, but never the take used until now: a Retake by accident doesn't lose it.
      const gone = r.previous.filter((t) => t !== was).pop()!;
      forget(gone);
      r.previous = r.previous.filter((t) => t !== gone);
    }
    return this.all();
  }

  async use(_project: string, line: string, number: number) {
    const r = this.row(line);
    if (r.take?.number === number) return this.all();
    const take = this.take(line, number);
    r.previous = r.previous.filter((t) => t !== take);
    this.put(r, take);
    return this.all();
  }

  /** One of the line's takes; its current one without a number. */
  private take(line: string, number?: number): Take {
    const { take, previous } = this.row(line);
    const t = number == null || take?.number === number ? take : previous.find((p) => p.number === number);
    if (!t) throw new Error("Record the line first");
    return t;
  }

  /** The host is sent the recording as it was made, and turns it to the voice's loudness when it's kept (DUB-64); a kept take goes again on the next keep. */
  async normalize(_project: string, line: string, on: boolean) {
    const r = this.row(line);
    const t = this.take(line);
    t.normalize = on;
    forget(t);
    if (r.state === "kept") r.state = "recorded";
    return this.all();
  }

  async keep(_project: string, line: string) {
    const r = this.row(line);
    if (r.take) {
      r.state = "kept";
      this.send(line, Math.max(0, r.take.startMs + r.take.offsetMs), r.take.rec, r.tries, r.take.normalize);
    }
    return this.all();
  }

  async move(_project: string, line: string, offsetMs: number) {
    const r = this.row(line);
    if (r.take) r.take.offsetMs = offsetMs;
    if (r.state === "kept") r.state = "recorded";
    return this.all();
  }

  async later(_project: string, line: string, on: boolean) {
    const r = this.row(line);
    r.state = on ? "later" : r.take ? "recorded" : "todo";
    return this.all();
  }

  /** A take's loudness, from the recording kept in memory (DUB-26). */
  async waveform(_project: string, line: string, number: number) {
    const t = this.take(line, number);
    return peaks(await this.heard(line, t.rec, t.normalize));
  }

  async audioUrl(project: string, line: string, number: number): Promise<string> {
    const t = this.take(line, number);
    if (t.url) return t.url;
    const { normalize } = t;
    const sound = wav(await this.heard(line, t.rec, normalize));
    // Normalized meanwhile: that sound is asked for by itself.
    if (t.normalize !== normalize) return this.audioUrl(project, line, number);
    return (t.url ??= URL.createObjectURL(sound));
  }
}
