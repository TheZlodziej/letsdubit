// A player's takes in a party, in the browser's own database (IndexedDB): the browser player's and the desktop app's.
import type { PartyLine, PartyTake, TakeShelf } from "../../ports";

const LINES = "lines";
/** When Record last stood on each line: apart from the lines, so it moves without writing their sound again. */
const PLACES = "places";
/** A game this old is over: its takes go. */
const OLD_MS = 2 * 24 * 3_600_000;

/** Sound is kept as the host gets it, in 16 bits: half the size. */
interface StoredTake extends Omit<PartyTake, "recording"> { rate: number; samples: Int16Array }
interface Stored extends Omit<PartyLine, "take" | "previous"> { party: string; game: number; at: number; take: StoredTake | null; previous: StoredTake[] }

interface Place { party: string; game: number; line: string; at: number }

const pack = ({ recording: { rate, samples }, ...t }: PartyTake): StoredTake => ({ ...t, rate, samples: Int16Array.from(samples, (v) => Math.max(-1, Math.min(1, v)) * 0x7fff) });
const unpack = ({ rate, samples, ...t }: StoredTake): PartyTake => ({ ...t, recording: { rate, samples: Float32Array.from(samples, (v) => v / 0x7fff) } });

const answer = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/** Without a database (a private window may refuse it) the takes last as long as the page. */
export function browserTakeShelf(name = "letsdubit.takes"): TakeShelf {
  let opened: Promise<IDBDatabase> | null = null;
  const open = async (of: string) => {
    opened ??= (() => {
      const r = indexedDB.open(name, 2);
      r.onupgradeneeded = () => {
        for (const s of [LINES, PLACES]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: ["party", "game", "line"] });
      };
      return new Promise<IDBDatabase>((ok, no) => {
        r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
        // Another page of an older app has it open: Record doesn't wait for that one to close.
        r.onerror = r.onblocked = () => no(r.error);
      });
    })();
    return (await opened).transaction(of, "readwrite").objectStore(of);
  };

  /** This game's rows; those of the party's other games, and old ones, go. */
  async function mine<R extends Place, T>(of: string, party: string, game: number, read: (row: R) => T): Promise<T[]> {
    const store = await open(of);
    const found: T[] = [];
    // One at a time: the other games' sound is never in memory all at once.
    await new Promise<void>((ok, no) => {
      const r = store.openCursor();
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const c = r.result;
        if (!c) return ok();
        const row = c.value as R;
        if (row.party === party && row.game === game) found.push(read(row));
        else if (row.party === party || row.at < Date.now() - OLD_MS) c.delete();
        c.continue();
      };
    });
    return found;
  }

  const put = async (of: string, row: Place | Stored) => {
    try { await answer((await open(of)).put(row)); } catch { /* no room: they last as long as the page */ }
  };

  return {
    async load(party, game) {
      try {
        const lines = await mine(LINES, party, game, ({ party: _p, game: _g, at: _at, take, previous, ...line }: Stored): PartyLine => ({ ...line, take: take && unpack(take), previous: previous.map(unpack) }));
        const places = await mine(PLACES, party, game, (p: Place) => p);
        return { lines, places: places.sort((a, b) => b.at - a.at).map((p) => p.line) };
      } catch {
        return { lines: [], places: [] };
      }
    },
    save: (party, game, { take, previous, ...line }) => put(LINES, { ...line, party, game, at: Date.now(), take: take && pack(take), previous: previous.map(pack) }),
    stand: (party, game, line) => put(PLACES, { party, game, line, at: Date.now() }),
  };
}
