// DUB-123. Jakub, 25 Dec: "it shows that the line is done but i cant see it in previous takes and i dont see the waveform
// (when i refresh page and rejoin the lobby after i record). Also, it only saves when I actually press next line."
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { PartyTakes, type GameShelf } from "../../client/ui/src/features/record/partyTakes";
import type { ClipFile, PartyLine, PlayerView, TakeShelf } from "../../client/ui/src/ports";
import { browser, desktopPlayer } from "./fakes/platform";

const LINES = [
  { id: "a", character: "Vela", startMs: 4_000, endMs: 5_000, text: "Hold the course." },
  { id: "b", character: "Vela", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map." },
];
const rec = (n: number) => ({ rate: 48_000, samples: new Float32Array(n).fill(0.5) });

/** The device's storage: it outlives the page. */
class FakeShelf implements TakeShelf {
  games = new Map<string, Map<string, PartyLine>>();
  async load(party: string, game: number) { return [...(this.games.get(`${party} ${game}`)?.values() ?? [])].map((l) => structuredClone(l)); }
  async save(party: string, game: number, line: PartyLine) {
    const k = `${party} ${game}`;
    if (!this.games.has(k)) this.games.set(k, new Map());
    this.games.get(k)!.set(line.line, structuredClone(line));
  }
  of(party: string, game: number): GameShelf { return { load: () => this.load(party, game), save: (l) => this.save(party, game, l) }; }
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("A player's takes", () => {
  type Sent = { line: string; at: number; samples: number; tries: number };
  const page = (shelf: FakeShelf, game = 7) => {
    const sent: Sent[] = [];
    const t = new PartyTakes(LINES, (line, at, r, tries) => { sent.push({ line, at, samples: r.samples.length, tries }); }, shelf.of("KXR-428", game));
    return { t, sent };
  };

  it("go to the host as soon as recording stops, without Next line", async () => {
    const { t, sent } = page(new FakeShelf());
    const rows = await t.save("", "a", 4_000, rec(1));
    expect(rows[0].state).toBe("kept");
    expect(sent).toEqual([{ line: "a", at: 4_000, samples: 1, tries: 1 }]);
    await t.keep("", "a");
    expect(sent, "Next line sends nothing twice").toHaveLength(1);
  });

  it("recorded again or gone back to, the one now used goes to the host", async () => {
    const { t, sent } = page(new FakeShelf());
    await t.save("", "a", 4_000, rec(1));
    await t.save("", "a", 4_000, rec(2));
    await t.use("", "a", 1);
    expect(sent.map((s) => s.samples)).toEqual([1, 2, 1]);
  });

  it("moved step by step, goes once", async () => {
    const { t, sent } = page(new FakeShelf());
    await t.save("", "a", 4_000, rec(1));
    vi.useFakeTimers();
    for (const ms of [100, 200, 300]) await t.move("", "a", ms);
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(1_000);
    expect(sent.map((s) => s.at)).toEqual([4_000, 4_300]);
  });

  it("a move isn't sent once the game is over", async () => {
    const { t, sent } = page(new FakeShelf());
    await t.save("", "a", 4_000, rec(1));
    vi.useFakeTimers();
    await t.move("", "a", 100);
    t.stop();
    vi.advanceTimersByTime(1_000);
    expect(sent).toHaveLength(1);
  });

  it("are all back after a reload: the take, its sound and waveform, and the previous ones", async () => {
    const shelf = new FakeShelf();
    const before = page(shelf);
    await before.t.save("", "a", 4_000, rec(4_800), false);
    await before.t.save("", "a", 4_100, rec(9_600), false);
    await before.t.move("", "a", 200);
    await before.t.later("", "b", true);

    const { t } = page(shelf);
    const [a, b] = await t.list();
    expect(a).toMatchObject({ state: "kept", number: 2, startMs: 4_100, offsetMs: 200, previous: [{ number: 1, startMs: 4_000, offsetMs: 0 }] });
    expect(b.state).toBe("later");
    expect((await t.waveform("", "a", 2)).length).toBeGreaterThan((await t.waveform("", "a", 1)).length);
    expect((await t.use("", "a", 1))[0]).toMatchObject({ number: 1, previous: [{ number: 2 }] });
    expect((await t.save("", "a", 4_000, rec(1)))[0].number, "numbers go on").toBe(3);
  });

  it("that didn't reach the host before the reload go after it; those that did don't", async () => {
    const shelf = new FakeShelf();
    const before = page(shelf);
    await before.t.save("", "a", 4_000, rec(1));
    await before.t.save("", "b", 10_000, rec(2));
    before.t.setUnsent(["a", "b"]);
    before.t.setUnsent(["b"]);

    const { t, sent } = page(shelf);
    await t.restore();
    expect(sent.map((s) => s.line)).toEqual(["b"]);
  });

  it("aren't the next game's", async () => {
    const shelf = new FakeShelf();
    await page(shelf, 7).t.save("", "a", 4_000, rec(1));
    expect((await page(shelf, 8).t.list())[0]).toMatchObject({ state: "todo", number: null });
  });
});

describe("Record after a reload", () => {
  const joined: Partial<PlayerView> = { status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", people: [], kept: ["a"], game: 7, unsent: [],
    roles: [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Ola", kept: 1 }], clips: [{ character: "Vela", count: 2 }], recording: true };

  it.each(["browser", "desktop"])("shows the take, its waveform and the previous takes (%s)", async (where) => {
    const shelf = new FakeShelf();
    const before = new PartyTakes(LINES, () => {}, shelf.of("KXR-428", 7));
    await before.save("", "a", 4_000, rec(48_000), false);
    await before.save("", "a", 4_000, rec(48_000), false);

    const d = where === "browser" ? browser() : desktopPlayer();
    d.player.clipFiles = LINES.map((line): ClipFile => ({ line, leadMs: 1000, url: `blob:${line.id}` }));
    render(<App platform={{ ...d.platform, takeShelf: shelf }} />);
    if (where === "desktop") await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit(joined));
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    const list = await screen.findByRole("navigation", { name: "Your lines" });
    fireEvent.click(await within(list).findByText("Hold the course."));
    const takes = await screen.findByRole("button", { name: /^Takes/ }) as HTMLButtonElement;
    await waitFor(() => expect(takes.disabled).toBe(false));
    expect(document.querySelector(".rec-none")).toBeNull();
    fireEvent.click(takes);
    expect(await screen.findByRole("button", { name: "Use take 1" })).toBeTruthy();
    // It wasn't sent before the reload: it is now.
    await waitFor(() => expect(d.player.sent.map((s) => s.line)).toEqual(["a"]));
  });
});
