// A player's takes in a party (DUB-12). Each goes to the host as soon as it's recorded, and is kept on this device while
// the game lasts (Jakub, 25 Dec: "it only saves when I actually press next line").
import type { LineTake, PartyLine, PartyTake, Recording, TakesPort } from "../../ports";
import { wav } from "../../wav";
import { matched } from "./loudness";
import { peaks } from "./peaks";

interface Take extends PartyTake { url: string | null }
/** `sending`: the player's session said the take is on its way, so it's sent once the session stops saying so. */
interface Row extends Omit<PartyLine, "line"> { take: Take | null; previous: Take[]; sending: boolean }

/** Where one game's lines are kept: `TakeShelf`, for this game. */
export interface GameShelf { load(): Promise<PartyLine[]>; save(line: PartyLine): Promise<void> }

/** A take that is moved or turned up goes to the host after this long without another change. */
const SETTLE_MS = 500;

/** How many takes a line keeps besides its current one, as `PREVIOUS_MAX` in client/core/src/take.rs. */
const PREVIOUS_MAX = 5;

const forget = (t: Take) => { if (t.url) URL.revokeObjectURL?.(t.url); t.url = null; };

/** How loud the original voice of a line is; null when it's silent or can't be read. */
type LoudnessOf = (line: string) => Promise<number | null>;

export class PartyTakes implements TakesPort {
  private loudnessOf: LoudnessOf = async () => null;
  private rows = new Map<string, Row>();
  private atHost = new Set<string>();
  private restored: Promise<void> | null = null;
  private settling = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(private lines: { id: string; startMs: number; endMs: number }[], private send: (line: string, startMs: number, rec: Recording, tries: number, normalize: boolean) => void,
    private shelf?: GameShelf) {}

  /** The takes from before a reload, once. Those the host didn't get yet go now. */
  restore(): Promise<void> {
    return (this.restored ??= (async () => {
      const own = (t: PartyTake): Take => ({ ...t, url: null });
      for (const { line, ...r } of await (this.shelf?.load() ?? [])) {
        this.rows.set(line, { ...r, take: r.take && own(r.take), previous: r.previous.map(own), sending: false });
        if (r.take && !r.sent) this.hand(line);
      }
    })());
  }

  /** The game is over: nothing of it may go to the next one. */
  stop() {
    for (const t of this.settling.values()) clearTimeout(t);
    this.settling.clear();
  }

  /** The lines with a take on its way, as the player's session says. */
  setUnsent(lines: string[]) {
    for (const [id, r] of this.rows) {
      if (r.sent || !r.take) continue;
      if (lines.includes(id)) r.sending = true;
      else if (r.sending) { r.sent = true; this.store(id); }
    }
  }

  private store(id: string) {
    const { state, tries, take, previous, sent } = this.row(id);
    const bare = ({ number, startMs, offsetMs, normalize, recording }: Take): PartyTake => ({ number, startMs, offsetMs, normalize, recording });
    void this.shelf?.save({ line: id, state, tries, take: take && bare(take), previous: previous.map(bare), sent });
  }

  /** The line's take goes to the host, in place of the one it had. */
  private hand(id: string) {
    clearTimeout(this.settling.get(id));
    this.settling.delete(id);
    const r = this.row(id);
    if (!r.take) return;
    this.changed(r);
    this.send(id, Math.max(0, r.take.startMs + r.take.offsetMs), r.take.recording, r.tries, r.take.normalize);
  }

  private changed(r: Row) { r.sent = r.sending = false; }

  /** Moved or turned up: it goes once that's done, not on each step. */
  private handSoon(id: string) {
    this.changed(this.row(id));
    clearTimeout(this.settling.get(id));
    this.settling.set(id, setTimeout(() => this.hand(id), SETTLE_MS));
  }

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
    if (!r) { r = { state: "todo", tries: 0, take: null, previous: [], sent: false, sending: false }; this.rows.set(id, r); }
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

  /** Makes `take` the line's current one, also at the host; the one it had becomes a previous one. */
  private put(id: string, take: Take) {
    const r = this.row(id);
    if (r.take) r.previous = [...r.previous, r.take].sort((a, b) => b.number - a.number);
    r.take = take;
    r.state = "kept";
    this.hand(id);
  }

  async list() { await this.restore(); return this.all(); }

  async save(_project: string, line: string, startMs: number, rec: Recording, normalize = true) {
    await this.restore();
    const r = this.row(line);
    const was = r.take;
    // Every recording counts, for the stats at the end (DUB-36).
    r.tries++;
    this.put(line, { number: r.tries, startMs, offsetMs: 0, recording: rec, url: null, normalize });
    if (r.previous.length > PREVIOUS_MAX) {
      // The oldest goes, but never the take used until now: a Retake by accident doesn't lose it.
      const gone = r.previous.filter((t) => t !== was).pop()!;
      forget(gone);
      r.previous = r.previous.filter((t) => t !== gone);
    }
    this.store(line);
    return this.all();
  }

  async use(_project: string, line: string, number: number) {
    const r = this.row(line);
    if (r.take?.number === number) return this.all();
    const take = this.take(line, number);
    r.previous = r.previous.filter((t) => t !== take);
    this.put(line, take);
    this.store(line);
    return this.all();
  }

  /** One of the line's takes; its current one without a number. */
  private take(line: string, number?: number): Take {
    const { take, previous } = this.row(line);
    const t = number == null || take?.number === number ? take : previous.find((p) => p.number === number);
    if (!t) throw new Error("Record the line first");
    return t;
  }

  /** The host is sent the recording as it was made, and turns it to the voice's loudness (DUB-64). */
  async normalize(_project: string, line: string, on: boolean) {
    const t = this.take(line);
    t.normalize = on;
    forget(t);
    this.handSoon(line);
    this.store(line);
    return this.all();
  }

  async keep(_project: string, line: string) {
    const r = this.row(line);
    if (r.take) {
      r.state = "kept";
      if (this.settling.has(line)) this.hand(line);
      this.store(line);
    }
    return this.all();
  }

  async move(_project: string, line: string, offsetMs: number) {
    const r = this.row(line);
    if (r.take) {
      r.take.offsetMs = offsetMs;
      this.handSoon(line);
      this.store(line);
    }
    return this.all();
  }

  async later(_project: string, line: string, on: boolean) {
    const r = this.row(line);
    r.state = on ? "later" : r.take ? "kept" : "todo";
    this.store(line);
    return this.all();
  }

  /** A take's loudness, from the recording kept in memory (DUB-26). */
  async waveform(_project: string, line: string, number: number) {
    const t = this.take(line, number);
    return peaks(await this.heard(line, t.recording, t.normalize));
  }

  async audioUrl(project: string, line: string, number: number): Promise<string> {
    const t = this.take(line, number);
    if (t.url) return t.url;
    const { normalize } = t;
    const sound = wav(await this.heard(line, t.recording, normalize));
    // Normalized meanwhile: that sound is asked for by itself.
    if (t.normalize !== normalize) return this.audioUrl(project, line, number);
    return (t.url ??= URL.createObjectURL(sound));
  }
}
