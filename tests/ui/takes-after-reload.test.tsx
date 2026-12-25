// DUB-123. Jakub, 25 Dec: "it shows that the line is done but i cant see it in previous takes and i dont see the waveform
// (when i refresh page and rejoin the lobby after i record)", and then: "it accepted the line when I refreshed ... you
// should resume on the take you left ... keep the audio without actually accepting the line".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { PartyTakes, type GameShelf } from "../../client/ui/src/features/record/partyTakes";
import type { ClipFile, PartyGame, PartyLine, PlayerView, TakeShelf } from "../../client/ui/src/ports";
import { browser, desktopPlayer } from "./fakes/platform";

const LINES = [
  { id: "a", character: "Vela", startMs: 4_000, endMs: 5_000, text: "Hold the course." },
  { id: "b", character: "Vela", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map." },
];
const rec = (n: number) => ({ rate: 48_000, samples: new Float32Array(n).fill(0.5) });

/** The device's storage: it outlives the page. */
class FakeShelf implements TakeShelf {
  games = new Map<string, { lines: Map<string, PartyLine>; places: string[] }>();
  private game(party: string, game: number) {
    const k = `${party} ${game}`;
    if (!this.games.has(k)) this.games.set(k, { lines: new Map(), places: [] });
    return this.games.get(k)!;
  }
  async load(party: string, game: number): Promise<PartyGame> {
    const g = this.game(party, game);
    return { lines: [...g.lines.values()].map((l) => structuredClone(l)), places: [...g.places] };
  }
  async save(party: string, game: number, line: PartyLine) { this.game(party, game).lines.set(line.line, structuredClone(line)); }
  async stand(party: string, game: number, line: string) { const g = this.game(party, game); g.places = [line, ...g.places.filter((l) => l !== line)]; }
  of(party: string, game: number): GameShelf {
    return { load: () => this.load(party, game), save: (l) => this.save(party, game, l), stand: (l) => this.stand(party, game, l) };
  }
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

  it("go to the host with Next line, not as soon as recording stops", async () => {
    const { t, sent } = page(new FakeShelf());
    expect((await t.save("", "a", 4_000, rec(1)))[0].state).toBe("recorded");
    expect(sent).toEqual([]);
    await t.keep("", "a");
    expect(sent).toEqual([{ line: "a", at: 4_000, samples: 1, tries: 1 }]);
    await t.keep("", "a");
    expect(sent, "Next line on a kept line sends nothing twice").toHaveLength(1);
  });

  it("are all back after a reload: the take, its sound and waveform, and the previous ones", async () => {
    const shelf = new FakeShelf();
    const before = page(shelf);
    await before.t.save("", "a", 4_000, rec(4_800), false);
    await before.t.save("", "a", 4_100, rec(9_600), false);
    await before.t.move("", "a", 200);
    await before.t.later("", "b", true);

    const { t, sent } = page(shelf);
    const [a, b] = await t.list();
    expect(a).toMatchObject({ state: "recorded", number: 2, startMs: 4_100, offsetMs: 200, previous: [{ number: 1, startMs: 4_000, offsetMs: 0 }] });
    expect(b.state).toBe("later");
    expect(sent, "nothing is kept by a reload").toEqual([]);
    expect((await t.waveform("", "a", 2)).length).toBeGreaterThan((await t.waveform("", "a", 1)).length);
    expect((await t.use("", "a", 1))[0]).toMatchObject({ number: 1, previous: [{ number: 2 }] });
    expect((await t.save("", "a", 4_000, rec(1)))[0].number, "numbers go on").toBe(3);
  });

  it("kept, that didn't reach the host before the reload go after it; those that did don't", async () => {
    const shelf = new FakeShelf();
    const before = page(shelf);
    await before.t.save("", "a", 4_000, rec(1));
    await before.t.save("", "b", 10_000, rec(2));
    await before.t.keep("", "a");
    await before.t.keep("", "b");
    before.t.setUnsent(["a", "b"]);
    before.t.setUnsent(["b"]);

    const { t, sent } = page(shelf);
    await t.restore();
    expect(sent.map((s) => s.line)).toEqual(["b"]);
  });

  it("a kept line stays kept after a reload; recorded again but not kept, it's not", async () => {
    const shelf = new FakeShelf();
    const before = page(shelf);
    await before.t.save("", "a", 4_000, rec(1));
    await before.t.keep("", "a");
    expect((await page(shelf).t.list())[0].state).toBe("kept");
    await before.t.save("", "a", 4_000, rec(2));
    const after = page(shelf);
    // The host still has the first one.
    after.t.setKept(["a"]);
    expect((await after.t.list())[0]).toMatchObject({ state: "recorded", number: 2 });
  });

  it("aren't the next game's", async () => {
    const shelf = new FakeShelf();
    await page(shelf, 7).t.save("", "a", 4_000, rec(1));
    expect((await page(shelf, 8).t.list())[0]).toMatchObject({ state: "todo", number: null });
  });
});

describe("Record after a reload", () => {
  const joined: Partial<PlayerView> = { status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", people: [], kept: [], game: 7, unsent: [],
    roles: [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Ola", kept: 0 }], clips: [{ character: "Vela", count: 2 }], recording: true };

  it.each(["browser", "desktop"])("opens on the line it was on, with its take, waveform and previous takes, not kept until Next line (%s)", async (where) => {
    const shelf = new FakeShelf();
    const before = new PartyTakes(LINES, () => {}, shelf.of("KXR-428", 7));
    await before.save("", "b", 10_000, rec(48_000), false);
    await before.save("", "b", 10_000, rec(48_000), false);
    before.stand("", "a");
    before.stand("", "b");

    const d = where === "browser" ? browser() : desktopPlayer();
    d.player.clipFiles = LINES.map((line): ClipFile => ({ line, leadMs: 1000, url: `blob:${line.id}` }));
    render(<App platform={{ ...d.platform, takeShelf: shelf }} />);
    if (where === "desktop") await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit(joined));
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    const list = await screen.findByRole("navigation", { name: "Your lines" });
    const line = (await within(list).findByText("Nobody touches the map.")).closest("button")!;
    expect(line.getAttribute("aria-current")).toBe("step");
    expect(within(line).getByRole("img").getAttribute("aria-label")).toMatch(/^Recorded/);
    const takes = await screen.findByRole("button", { name: /^Takes/ }) as HTMLButtonElement;
    await waitFor(() => expect(takes.disabled).toBe(false));
    expect(document.querySelector(".rec-none")).toBeNull();
    fireEvent.click(takes);
    expect(await screen.findByRole("button", { name: "Use take 1" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(d.player.sent).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /^Next line/ }));
    await waitFor(() => expect(d.player.sent.map((s) => s.line)).toEqual(["b"]));
  });
});
