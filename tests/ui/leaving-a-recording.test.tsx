// DUB-156, Jakub, 26 Dec: "in multiplayer, there should also be a button that goes back to progress screen next to finish
// early one. Also, you can now go to result screen before you finish recording. it should also ask first and say that the
// game is gonna end […] or we can completely block/hide irrelevant buttons".
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { LobbyView } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeTakes, browser, desktopPlayer, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty, startSolo } from "./fakes/play";

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const OLA = { peer: 1, name: "Ola", device: "desktop", connected: true, inLobby: true } as LobbyView["players"][number];
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.queryByRole("link", { name });
/** Not the one of a notification. */
const progress = () => within(document.querySelector<HTMLElement>(".rec-lines-f")!).getByRole("button", { name: "Progress" }) as HTMLButtonElement;
const footer = () => [...document.querySelectorAll<HTMLElement>(".rec-lines-f > .btn")].map((b) => b.title);

function desktop() {
  const d = hostingDesktop(JAKUB, "online");
  const takes = new FakeTakes();
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: 0, state: "ready", percent: null }];
  d.projects.scripts.a = {
    characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#3FE0A0" }],
    lines: [{ id: "1", character: "v", startMs: 0, endMs: 1_000, text: "Hi" }, { id: "2", character: "b", startMs: 2_000, endMs: 3_000, text: "Go" }],
  };
  takes.lines.a = [{ id: "1", startMs: 0, endMs: 1_000 }, { id: "2", startMs: 2_000, endMs: 3_000 }];
  return { ...d, takes, platform: { ...d.platform, takes, exporter: new FakeExport(), mic: new FakeMic("allowed") } };
}

/** A party's game is on, on the host's Progress. */
async function hosting() {
  const d = desktop();
  render(<App platform={d.platform} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
  act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 0 }, kept: 0 },
    { id: "b", part: { kind: "player", name: "Ola" }, clips: { sent: 1, failed: 0, total: 1 }, kept: 0 }] }));
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  await screen.findByRole("button", { name: "Record your lines" });
  return d;
}

const GAME = { status: "joined" as const, code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], clips: [{ character: "Vela", count: 1 }],
  roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola" }] };

/** The same for a player, on their Progress. */
async function playing(where: string) {
  const d = where === "browser" ? browser() : desktopPlayer();
  d.player.clipFiles = [{ line: { id: "1", character: "v", startMs: 2_000, endMs: 3_000, text: "Hi" }, leadMs: 1000, url: "blob:1" }];
  render(<App platform={d.platform} />);
  if (where === "desktop") await screen.findByRole("link", { name: "Play" });
  act(() => d.player.emit({ ...GAME, recording: false }));
  if (where === "desktop") fireEvent.click(await screen.findByRole("link", { name: "Lobby" }));
  await screen.findByRole("button", { name: "Leave party" });
  act(() => d.player.emit({ recording: true }));
  await screen.findByRole("table", { name: "Progress" });
  return d;
}

describe("Progress on Record, in a party", () => {
  it("is next to Finish early for the host, and only changes the page", async () => {
    const d = await hosting();
    await waitFor(() => expect(button("Record your lines").disabled).toBe(false));
    fireEvent.click(button("Record your lines"));
    await screen.findByRole("navigation", { name: "Your lines" });
    expect(footer()).toEqual(["Progress", "Finish early"]);
    await waitFor(() => expect(progress().disabled).toBe(false));
    fireEvent.click(progress());
    await screen.findByRole("table", { name: "Progress" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect([d.host.cancels, d.host.recordingEnds, d.takes.calls.at(-1) === "end"]).toEqual([0, 0, false]);
  });

  it.each(["desktop", "browser"])("is there for a player, %s", async (where) => {
    const p = await playing(where);
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    await screen.findByRole("navigation", { name: "Your lines" });
    expect(footer()).toEqual(["Progress"]);
    await waitFor(() => expect(progress().disabled).toBe(false));
    fireEvent.click(progress());
    await screen.findByRole("table", { name: "Progress" });
    expect(p.player.leaves).toBe(0);
  });

  it("isn't there alone", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(button("Start recording").disabled).toBe(false));
    fireEvent.click(button("Start recording"));
    await screen.findByRole("navigation", { name: "Your lines" });
    expect(footer()).toEqual(["Finish early"]);
    expect(link("Result")).toBeNull();
  });

  // They were one over the other at the list's usual 300 px.
  it("shares the row with Finish early, and goes over it when the list is narrow", () => {
    const css = readFileSync("client/ui/src/components/app.css", "utf8");
    expect(css).toMatch(/\.rec-lines-f\{[^}]*display:flex;flex-wrap:wrap;gap:8px/);
    expect(css).toMatch(/\.rec-lines-f>\.btn\{flex:1 0 auto;padding:0 6px\}/);
  });
});

describe("Result, while a party records", () => {
  it("isn't in the sidebar, on Progress or on Record, until the recording has ended", async () => {
    await hosting();
    expect(link("Result")).toBeNull();
    await waitFor(() => expect(button("Record your lines").disabled).toBe(false));
    fireEvent.click(button("Record your lines"));
    await screen.findByRole("navigation", { name: "Your lines" });
    expect(link("Result")).toBeNull();
    fireEvent.click(progress());
    fireEvent.click(await screen.findByRole("button", { name: "End recording" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "End recording" }));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    // Left without an export, it can be found again (DUB-148).
    fireEvent.click(link("Library")!);
    fireEvent.click(link("Result")!);
    await waitFor(() => expect(button("Export").disabled).toBe(false));
  });
});

describe("A game doesn't end without asking", () => {
  it.each(["Play", "Projects", "Library", "Settings"])("%s in the sidebar asks the host, from Record too", async (to) => {
    const d = await hosting();
    await waitFor(() => expect(button("Record your lines").disabled).toBe(false));
    fireEvent.click(button("Record your lines"));
    await screen.findByRole("navigation", { name: "Your lines" });
    fireEvent.click(link(to)!);
    const ask = await screen.findByRole("alertdialog", { name: "Cancel the game?" });
    expect(ask.textContent).toContain("The game ends and its takes are lost. Ola goes back to the lobby.");
    fireEvent.click(within(ask).getByRole("button", { name: "Keep recording" }));
    expect(d.host.cancels).toBe(0);
    expect(screen.getByRole("navigation", { name: "Your lines" })).toBeTruthy();
  });

  it.each(["desktop", "browser"])("Leave party in a player's lobby asks while it records, %s", async (where) => {
    const p = await playing(where);
    fireEvent.click(button("Back"));
    fireEvent.click(await screen.findByRole("button", { name: "Leave party" }));
    const ask = await screen.findByRole("alertdialog", { name: "Leave the party?" });
    expect(p.player.leaves).toBe(0);
    fireEvent.click(within(ask).getByRole("button", { name: "Leave the party" }));
    await waitFor(() => expect(p.player.leaves).toBe(1));
  });
});
