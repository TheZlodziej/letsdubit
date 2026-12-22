// Jakub, 18 Dec 12:52: players see Progress and start in it, Back from dubbing, old lines, history, Record again (DUB-38).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hostParty } from "./fakes/play";
import { App } from "../../client/ui/src/App";
import { browser, desktopPlayer, FakeExport, FakeMic, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const ROLES = [
  { name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Ola", kept: 0 },
  { name: "Bolt", colour: "#22C55E", lines: 4, playedBy: "Marek", kept: 3 },
  { name: "Rook", colour: "#F59E0B", lines: 1, playedBy: "Sam", kept: 0 },
  { name: "Crowd", colour: "#9AA1AC", lines: 5, playedBy: null },
];
const PEOPLE = [
  { peer: 1, name: "Ola", device: "browser" as const, connected: true },
  { peer: 2, name: "Sam", device: "desktop" as const, connected: false },
];
const GAME = { status: "joined" as const, code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", people: PEOPLE, roles: ROLES, clips: [{ character: "Vela", count: 2 }] };
const clip = (id: string, startMs: number, text: string) => ({ line: { id, character: "v", startMs, endMs: startMs + 1000, text }, leadMs: 1000, url: `blob:${id}` });
const CLIPS = [clip("1", 2_000, "Hold the course."), clip("2", 6_000, "Seal it.")];

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const back = () => screen.getByRole("button", { name: "Back" }) as HTMLButtonElement;
const progress = () => screen.findByRole("table", { name: "Progress" });

async function play(where: string) {
  const d = where === "browser" ? browser() : desktopPlayer();
  d.player.clipFiles = CLIPS;
  render(<App platform={d.platform} />);
  if (where === "desktop") await screen.findByRole("link", { name: "Play" });
  act(() => d.player.emit({ ...GAME, recording: false }));
  if (where === "desktop") await screen.findByRole("link", { name: "Lobby" });
  else await screen.findByRole("complementary", { name: "Party" });
  act(() => d.player.emit({ recording: true }));
  return d;
}

// The web version has no sidebar (Jakub, 19 Dec 20:12), so Result is told by its own button.
const onResult = () => screen.findByRole("button", { name: "Back to lobby" });

describe.each(["browser", "desktop"])("A player's Progress, %s (DUB-38)", (where) => {
  it("opens when recording starts: everyone's lines, no End recording, one button to Record", async () => {
    await play(where);
    const table = await progress();
    const row = (n: string) => within(table).getByRole("row", { name: n });
    expect(within(row("Vela")).getByText("Ola (you)")).toBeTruthy();
    expect(within(row("Bolt")).getByText("3 / 4")).toBeTruthy();
    expect(within(row("Rook")).getByText("Disconnected")).toBeTruthy();
    expect(within(row("Crowd")).getAllByText("Original voice").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "End recording" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Record your lines" }));
    expect((await screen.findAllByText("Hold the course.")).length).toBeGreaterThan(0);
  });

  it("Back goes from dubbing to Progress, without asking to leave, and takes stay", async () => {
    const d = await play(where);
    await progress();
    fireEvent.click(screen.getByRole("button", { name: "Record your lines" }));
    const list = () => screen.findByRole("navigation", { name: "Your lines" });
    await within(await list()).findByRole("button", { name: /Hold the course/ });
    fireEvent.keyDown(document.body, { key: "l" });
    const flagged = async () => within(await list()).findAllByRole("img", { name: "Left for later" });
    await flagged();
    await waitFor(() => expect(back().disabled).toBe(false));
    expect(back().title).toBe(where === "desktop" ? "Back to Progress" : back().title);
    fireEvent.click(back());
    await progress();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.player.leaves).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Record your lines" }));
    await flagged();
  });

  it("Record waits for all the player's clips", async () => {
    const d = await play(where);
    await progress();
    act(() => d.player.emit({ clips: [{ character: "Vela", count: 1 }] }));
    const b = screen.getByRole("button", { name: "Record your lines" }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe("Waiting for clips from the host");
  });

  it("once the game ends, Back doesn't lead into it", async () => {
    const d = await play(where);
    await progress();
    fireEvent.click(screen.getByRole("button", { name: "Record your lines" }));
    await screen.findByRole("navigation", { name: "Your lines" });
    act(() => d.player.emit({ recording: false }));
    await onResult();
    await waitFor(() => expect(back().disabled).toBe(true));
    // The mouse's or the browser's own Back stays out of the game too.
    act(() => history.back());
    await new Promise((r) => setTimeout(r, 100));
    await onResult();
  });

  it("a short connection drop keeps the player where they were", async () => {
    const d = await play(where);
    await progress();
    act(() => d.player.emit({ status: "reconnecting" }));
    await progress();
    expect(screen.getByText("Connection lost. Reconnecting…")).toBeTruthy();
    act(() => d.player.emit({ status: "joined" }));
    await progress();
  });
});

describe("The host goes between Progress and dubbing (DUB-38)", () => {
  async function hosting() {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 1_000, endMs: 2_000, text: "Hold." }] };
    const takes = new FakeTakes();
    takes.lines.p = [{ id: "a", startMs: 1_000, endMs: 2_000 }];
    render(<App platform={{ ...d.platform, takes, mic: new FakeMic(), exporter: new FakeExport() }} />);
    await hostParty(d.host);
    await choose(() => screen.getByLabelText("Project"), "p");
    await waitFor(() => expect(document.querySelector('[data-character="Vela"]')).toBeTruthy());
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [], recording: false,
      cast: [{ id: "v", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 0 }] }));
    const start = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(start.disabled).toBe(false));
    fireEvent.click(start);
    await screen.findByRole("row", { name: "Vela" });
    return d;
  }

  it("Back from dubbing goes to Progress and doesn't ask", async () => {
    const d = await hosting();
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    await screen.findByRole("navigation", { name: "Your lines" });
    await waitFor(() => expect(back().title).toBe("Back to Progress"));
    fireEvent.click(back());
    await progress();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.host.recordingEnds).toBe(0);
  });

  it("once the host ends the game, Back doesn't lead into it", async () => {
    const d = await hosting();
    fireEvent.click(screen.getByRole("button", { name: "End recording" }));
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "End recording?" })).getByRole("button", { name: "End recording" }));
    await waitFor(() => expect(d.host.recordingEnds).toBe(1));
    await waitFor(() => expect(screen.getByRole("link", { name: "Result" }).getAttribute("aria-current")).toBe("page"));
    await waitFor(() => expect(back().disabled).toBe(true));
  });
});

describe("Test mic: Record again (DUB-38)", () => {
  it("is a square button with the arrow every retry has", async () => {
    render(<App platform={browser("KXR-428").platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Test mic" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    const again = await screen.findByRole("button", { name: "Record again" });
    expect(again.className).toBe("btn sq");
    // Turning left is Use default (DUB-81), so this one turns right, as Retake and Try again do.
    expect(again.querySelector("svg")?.getAttribute("data-icon")).toBe("retry");
    expect(css).toMatch(/\.btn\.sq\{[^}]*width:36px;[^}]*padding:0;[^}]*justify-content:center/);
  });
});
