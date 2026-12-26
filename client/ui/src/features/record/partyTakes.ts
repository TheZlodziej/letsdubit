// A player's takes in a party (DUB-12). A kept take goes to the host; all of them stay on this device while the game lasts,
// so a reload has them as they were (Jakub, 25 Dec: "keep the audio without actually accepting the line").
import type { LineTake, PartyGame, PartyLine, PartyTake, Recording, TakesPort } from "../../ports";
import { wav } from "../../wav";
import { matched } from "./loudness";
import { peaks } from "./peaks";

interface Take extends PartyTake { url: string | null }
/** `sending`: the player's session said the take is on its way, so it's sent once the session stops saying so. */
interface Row extends Omit<PartyLine, "line"> { take: Take | null; previous: Take[]; sending: boolean }

/** Where one game's lines are kept: `TakeShelf`, for this game. */
export interface GameShelf { load(): Promise<PartyGame>; save(line: PartyLine): Promise<void>; stand(line: string): Promise<void> }

/** How many takes a line keeps besides its current one, as `PREVIOUS_MAX` in client/core/src/take.rs. */
const PREVIOUS_MAX = 5;

const forget = (t: Take) => { if (t.url) URL.revokeObjectURL?.(t.url); t.url = null; };

/** The recording without its first `ms`: moved to before the video's start, that part isn't heard (DUB-128). */
const without = (rec: Recording, ms: number): Recording => ({ rate: rec.rate, samples: rec.samples.slice(Math.round((ms * rec.rate) / 1000)) });

/** How loud the original voice of a line is; null when it's silent or can't be read. */
type LoudnessOf = (line: string) => Promise<number | null>;

export class PartyTakes implements TakesPort {
  private loudnessOf: LoudnessOf = async () => null;
  private rows = new Map<string, Row>();
  private atHost = new Set<string>();
  /** The lines cleared for another try (DUB-185): to do, though the host may still have their take. */
  private again = new Set<string>();
  private hearing = new Set<() => void>();
  private restored: Promise<void> | null = null;
  /** The lines Record stood on before a reload, the last one first; none once it's open. */
  private places: string[] = [];
  constructor(private lines: { id: string; startMs: number; endMs: number }[], private send: (line: string, startMs: number, rec: Recording, tries: number, normalize: boolean) => void,
    private shelf?: GameShelf) {}

  /** The takes from before a reload, once, as they were. Kept ones the host didn't get yet go now. */
  restore(): Promise<void> {
    return (this.restored ??= (async () => {
      const own = (t: PartyTake): Take => ({ ...t, url: null });
      const { lines, places } = await (this.shelf?.load() ?? { lines: [], places: [] });
      this.places = places;
      for (const { line, ...r } of lines) {
        this.rows.set(line, { ...r, take: r.take && own(r.take), previous: r.previous.map(own), sending: false });
        if (r.state === "kept" && !r.sent) this.hand(line);
      }
    })());
  }

  /** The line to come back to after a reload; null when there is none. */
  async place() {
    await this.restore();
    return this.places.find((id) => this.lines.some((l) => l.id === id)) ?? null;
  }

  /** Record stands on this line now. */
  stand(_project: string, line: string) {
    this.places = [];
    void this.shelf?.stand(line);
  }

  /** The lines with a take on its way, as the player's session says. */
  setUnsent(lines: string[]) {
    for (const [id, r] of this.rows) {
      if (r.sent || r.state !== "kept") continue;
      if (lines.includes(id)) r.sending = true;
      else if (r.sending) { r.sent = true; this.store(id); }
    }
  }

  /** The host couldn't save these lines' takes: they wait to be kept again (DUB-148). */
  setLost(lines: string[]) {
    let any = false;
    for (const id of lines) {
      const r = this.rows.get(id);
      if (r?.state !== "kept") continue;
      r.state = "recorded";
      r.sent = r.sending = false;
      this.store(id);
      any = true;
    }
    if (any) this.hearing.forEach((changed) => changed());
  }

  onChange(changed: () => void) {
    this.hearing.add(changed);
    return () => { this.hearing.delete(changed); };
  }

  private store(id: string) {
    const { state, tries, take, previous, sent } = this.row(id);
    const bare = ({ number, startMs, offsetMs, normalize, recording }: Take): PartyTake => ({ number, startMs, offsetMs, normalize, recording });
    void this.shelf?.save({ line: id, state, tries, take: take && bare(take), previous: previous.map(bare), sent });
  }

  /** The line's take goes to the host, in place of the one it had. */
  private hand(id: string) {
    const r = this.row(id);
    if (!r.take) return;
    r.sent = r.sending = false;
    const at = r.take.startMs + r.take.offsetMs;
    this.send(id, Math.max(0, at), at < 0 ? without(r.take.recording, -at) : r.take.recording, r.tries, r.take.normalize);
  }

  /** The lines this player has clips for, read each time Record opens. */
  setLines(lines: { id: string; startMs: number; endMs: number }[], loudnessOf?: LoudnessOf) {
    this.lines = lines;
    if (loudnessOf) this.loudnessOf = loudnessOf;
  }

  /** Lines the host has a kept take of from before this page was loaded (DUB-123): they are kept, though their sound isn't here. */
  setKept(lines: string[]) { this.atHost = new Set(lines); }

  /** The take as the host will make it: at the original voice's loudness with Match original volume on (Jakub, 22 Dec:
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
        line: l.id, state: state === "todo" && this.atHost.has(l.id) && !this.again.has(l.id) && !previous.length ? "kept" : state, number: take?.number ?? null, startMs: take?.startMs ?? null, offsetMs: take?.offsetMs ?? 0, normalized: take?.normalize,
        previous: previous.map(({ number, startMs, offsetMs }) => ({ number, startMs, offsetMs })),
      };
    });
  }

  /** Makes `take` the line's current one, not kept yet; the one it had becomes a previous one. */
  private put(id: string, take: Take) {
    const r = this.row(id);
    if (r.take) r.previous = [...r.previous, r.take].sort((a, b) => b.number - a.number);
    r.take = take;
    r.state = "recorded";
  }

  async list() { await this.restore(); return this.all(); }

  async save(_project: string, line: string, startMs: number, rec: Recording, normalize = true) {
    await this.restore();
    const r = this.row(line);
    const was = r.take;
    // Every recording counts, for the stats at the end (DUB-36).
    r.tries++;
    this.put(line, { number: r.tries, startMs, offsetMs: 0, recording: rec, url: null, normalize });
    this.trim(r, was);
    this.store(line);
    return this.all();
  }

  /** The oldest previous take goes, but never `was`, the one used until now: a Retake by accident doesn't lose it. */
  private trim(r: Row, was: Take | null) {
    if (r.previous.length <= PREVIOUS_MAX) return;
    const gone = r.previous.filter((t) => t !== was).pop()!;
    forget(gone);
    r.previous = r.previous.filter((t) => t !== gone);
  }

  async clear(_project: string, line: string) {
    const r = this.row(line);
    const was = r.take;
    this.again.add(line);
    if (was) r.previous = [...r.previous, was].sort((a, b) => b.number - a.number);
    r.take = null;
    r.state = "todo";
    r.sent = r.sending = false;
    this.trim(r, was);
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
    if (!t) throw new Error("@no_take");
    return t;
  }

  /** The host is sent the recording as it was made, and turns it to the voice's loudness when it's kept (DUB-64); a kept take goes again on the next keep. */
  async normalize(_project: string, line: string, on: boolean) {
    const t = this.take(line);
    t.normalize = on;
    forget(t);
    this.changed(line);
    return this.all();
  }

  /** Moved or turned up: a kept take has to be kept again. */
  private changed(line: string) {
    const r = this.row(line);
    if (r.state === "kept") r.state = "recorded";
    this.store(line);
  }

  async keep(_project: string, line: string) {
    const r = this.row(line);
    // Kept already: the host has it, or it's on its way.
    if (r.take && r.state !== "kept") {
      r.state = "kept";
      this.hand(line);
      this.store(line);
    }
    return this.all();
  }

  async move(_project: string, line: string, offsetMs: number) {
    const r = this.row(line);
    if (r.take) {
      r.take.offsetMs = offsetMs;
      this.changed(line);
    }
    return this.all();
  }

  async later(_project: string, line: string, on: boolean) {
    const r = this.row(line);
    r.state = on ? "later" : r.take ? "recorded" : "todo";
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
