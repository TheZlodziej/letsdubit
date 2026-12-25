// A player's takes in a party, in the browser's own database (IndexedDB): the browser player's and the desktop app's.
import type { PartyLine, PartyTake, TakeShelf } from "../../ports";

const STORE = "lines";
/** A game this old is over: its takes go. */
const OLD_MS = 2 * 24 * 3_600_000;

/** Sound is kept as the host gets it, in 16 bits: half the size. */
interface StoredTake extends Omit<PartyTake, "recording"> { rate: number; samples: Int16Array }
interface Stored extends Omit<PartyLine, "take" | "previous"> { party: string; game: number; at: number; take: StoredTake | null; previous: StoredTake[] }

const pack = ({ recording: { rate, samples }, ...t }: PartyTake): StoredTake => ({ ...t, rate, samples: Int16Array.from(samples, (v) => Math.max(-1, Math.min(1, v)) * 0x7fff) });
const unpack = ({ rate, samples, ...t }: StoredTake): PartyTake => ({ ...t, recording: { rate, samples: Float32Array.from(samples, (v) => v / 0x7fff) } });

const answer = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/** Without a database (a private window may refuse it) the takes last as long as the page. */
export function browserTakeShelf(name = "letsdubit.takes"): TakeShelf {
  let opened: Promise<IDBDatabase> | null = null;
  const lines = async (mode: IDBTransactionMode) => {
    opened ??= (() => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: ["party", "game", "line"] });
      return answer(r);
    })();
    return (await opened).transaction(STORE, mode).objectStore(STORE);
  };
  return {
    async load(party, game) {
      try {
        const store = await lines("readwrite");
        const found: PartyLine[] = [];
        // One at a time: the other games' sound is never in memory all at once.
        await new Promise<void>((ok, no) => {
          const r = store.openCursor();
          r.onerror = () => no(r.error);
          r.onsuccess = () => {
            const c = r.result;
            if (!c) return ok();
            const { party: p, game: g, at, take, previous, ...line } = c.value as Stored;
            if (p === party && g === game) found.push({ ...line, take: take && unpack(take), previous: previous.map(unpack) });
            else if (p === party || at < Date.now() - OLD_MS) c.delete();
            c.continue();
          };
        });
        return found;
      } catch {
        return [];
      }
    },
    async save(party, game, { take, previous, ...line }) {
      const row: Stored = { ...line, party, game, at: Date.now(), take: take && pack(take), previous: previous.map(pack) };
      try { await answer((await lines("readwrite")).put(row)); } catch { /* no room: they last as long as the page */ }
    },
  };
}
