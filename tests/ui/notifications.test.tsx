// DUB-81. Jakub, 22 Dec: "notifications icon (on the top app bar) so you can go to different screens and still see all
// the notifications".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { Bell, PopUps } from "../../client/ui/src/features/notifications/Notifications";
import { ago, createNotes } from "../../client/ui/src/features/notifications/notes";
import { hostNotes, playerNotes } from "../../client/ui/src/features/notifications/partyNotes";
import { projectNote } from "../../client/ui/src/features/notifications/projectNotes";
import type { LobbyView, PlayerView, Project } from "../../client/ui/src/ports";
import { browser, desktop, FakeMacWindow, PLAYER_IDLE } from "./fakes/platform";

afterEach(cleanup);
const titles = (notes: { title: string }[]) => notes.map((n) => n.title);

describe("The list", () => {
  it("newest first; one with the same key takes the last one's place (AC4)", () => {
    const notes = createNotes(() => 0);
    notes.add({ kind: "back", title: "Connection lost", key: "connection" });
    notes.add({ kind: "ok", title: "“Space Pirates” is ready." });
    notes.add({ kind: "on", title: "Connected again", key: "connection" });
    expect(titles([...notes.list()])).toEqual(["Connected again", "“Space Pirates” is ready."]);
  });

  it("keeps the last hundred", () => {
    const notes = createNotes();
    for (let i = 0; i < 120; i++) notes.add({ kind: "info", title: `${i}` });
    expect(notes.list()).toHaveLength(100);
    expect(notes.list()[0].title).toBe("119");
  });

  it("says how long ago", () => {
    expect([0, 59_000, 60_000, 59 * 60_000, 60 * 60_000].map((ms) => ago(0, ms))).toEqual(["Just now", "Just now", "1 min ago", "59 min ago", "1 h ago"]);
  });
});

const lobby = (v: Partial<LobbyView> = {}): LobbyView => ({ status: "open", code: "K7P2QX", joinLink: null, players: [], ...v });
const ola = { peer: 2, name: "Ola", connected: true } as LobbyView["players"][number];

describe("What the party says", () => {
  it("the host hears who joined, dropped, came back and left", () => {
    const [none, here, away] = [lobby(), lobby({ players: [ola] }), lobby({ players: [{ ...ola, connected: false }] })];
    expect([[none, here], [here, away], [away, here], [here, none]].map(([a, b]) => titles(hostNotes(a, b)))).toEqual([["Ola joined the lobby."], ["Ola lost connection."], ["Ola is back."], ["Ola left."]]);
    // Jakub, 26 Dec: "when kicking someone from lobby, the notification shouldnt say that that person left but was kicked".
    expect(titles(hostNotes(here, lobby({ removed: [2] })))).toEqual(["Ola was removed from the party."]);
    // One person is one notification.
    expect(new Set([...hostNotes(none, here), ...hostNotes(here, away)].map((n) => n.key)).size).toBe(1);
  });

  it("a connection that drops and comes back shares a key (AC4)", () => {
    const [a] = hostNotes(lobby(), lobby({ status: "reconnecting" }));
    const [b] = hostNotes(lobby({ status: "reconnecting" }), lobby());
    expect([a.title, b.title, a.key === b.key]).toEqual(["The connection was lost. Reconnecting…", "You're connected again.", true]);
  });

  it("opening a lobby isn't news; one that ends by itself is", () => {
    expect(hostNotes(lobby({ status: "connecting" }), lobby({ players: [ola] }))).toEqual([]);
    expect(hostNotes(lobby(), lobby({ status: "closed" }))[0]).toMatchObject({ kind: "err", title: "The party ended because the connection to the server was lost." });
  });

  it("a player hears about the host and the game, not about themselves", () => {
    const at = (v: Partial<PlayerView>): PlayerView => ({ ...PLAYER_IDLE, status: "joined", code: "K7P2QX", hostName: "Jakub", me: 5, people: [], ...v });
    expect(titles(playerNotes(at({}), at({ people: [{ ...ola, peer: 5 }] })))).toEqual([]);
    expect(titles(playerNotes(at({}), at({ hostAway: true })))).toEqual(["Jakub lost connection."]);
    expect(titles(playerNotes(at({}), at({ recording: true })))).toEqual([]);
    expect(playerNotes(at({}), at({ status: "ended", ended: "kicked" }))[0]).toMatchObject({ kind: "err", title: "The host removed you from the party." });
  });
});

describe("What a project says", () => {
  const p = (v: Partial<Project>): Project => ({ id: "a", name: "Space Pirates", lengthMs: 1, editedMs: 1, state: "finding", percent: 5, ...v }) as Project;
  it("ready or why not, once; stopping it yourself says nothing", () => {
    expect(projectNote(p({}), p({ state: "ready", characters: 1, lines: 12 }))).toMatchObject({ kind: "ok", title: "“Space Pirates” is ready.", text: "1 character, 12 lines" });
    expect(projectNote(p({}), p({ state: "unfinished", error: "@disk_full" }))).toMatchObject({ kind: "err", title: "Failed to finish “Space Pirates” because your disk is full." });
    expect(projectNote(p({}), p({ state: "unfinished", error: "Stopped" }))).toBeNull();
    expect(projectNote(p({ state: "ready" }), p({ state: "ready" }))).toBeNull();
    expect(projectNote(p({}), p({ percent: 6 }))).toBeNull();
  });
});

describe("The bell and the pop-ups", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(document, "hasFocus").mockReturnValue(true); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  const show = () => {
    const notes = createNotes();
    render(<><Bell notes={notes} /><PopUps notes={notes} /></>);
    return notes;
  };
  const pops = () => [...document.querySelectorAll(".pop .b")].map((e) => e.textContent);

  it("good news leaves the corner after 5 seconds, a problem stays, and both stay in the list", () => {
    const notes = show();
    act(() => { notes.add({ kind: "ok", title: "“Space Pirates” is ready." }); notes.add({ kind: "err", title: "2 clips failed" }); });
    expect(pops()).toEqual(["2 clips failed", "“Space Pirates” is ready."]);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(pops()).toEqual(["2 clips failed"]);
    fireEvent.click(screen.getByRole("button", { name: "Notifications, 2 new" }));
    expect(within(screen.getByRole("dialog", { name: "Notifications" })).getAllByRole("listitem")).toHaveLength(2);
    expect(pops()).toEqual([]);
  });

  it("stays while the mouse is on it", () => {
    const notes = show();
    act(() => { notes.add({ kind: "ok", title: "“Space Pirates” is ready." }); });
    fireEvent.pointerEnter(document.querySelector(".pop")!);
    act(() => { vi.advanceTimersByTime(9000); });
    expect(pops()).toEqual(["“Space Pirates” is ready."]);
  });

  it("filters, marks all as read, clears and closes with Esc", () => {
    const notes = show();
    act(() => { notes.add({ kind: "ok", title: "“Space Pirates” is ready." }); notes.add({ kind: "lost", title: "Ola lost connection" }); });
    fireEvent.click(screen.getByRole("button", { name: "Notifications, 2 new" }));
    const list = () => [...document.querySelectorAll(".note-title")].map((e) => e.textContent);
    fireEvent.click(screen.getByRole("radio", { name: "Warnings" }));
    expect(list()).toEqual(["Ola lost connection"]);
    fireEvent.click(screen.getByRole("radio", { name: "Errors" }));
    expect(screen.getByText("No notifications")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "All" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(list()).toEqual([]);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// Jakub, 25 Dec: "i think the notifications should appear on top right (so they are near the notifications button)".
// 26 Dec: "the notifications should be on top right (in the corner) not in the same line as the bell icon."
describe("In the top right corner (DUB-144, DUB-152)", () => {
  const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
  const value = (selector: string, prop: string) => {
    const rule = css.split("\n").find((l) => l.startsWith(`${selector}{`)) ?? "";
    return new RegExp(`[{;]${prop}:([^;}]*)`).exec(rule)?.[1];
  };

  it("a notification is at the window's right edge everywhere, and nothing moves it on one screen", () => {
    expect([value(".pops", "position"), value(".pops", "right")]).toEqual(["fixed", "8px"]);
    expect(value(".pops", "bottom")).toBeUndefined();
    expect(value(".notes[data-edge]", "right")).toBe("8px");
    expect(css).not.toContain("body:has(.rec-lines-f) .pops");
  });

  it("under the browser's taller bar too", () => {
    const px = (v?: string) => Number(/^(\d+)px$/.exec(v ?? "")![1]);
    expect(px(value(".pops", "top"))).toBeGreaterThanOrEqual(px(value(".titlebar", "height")));
    expect(px(value(".app:has(.titlebar[data-web]) :is(.notes,.pops)", "top"))).toBeGreaterThanOrEqual(px(value(".titlebar[data-web]", "height")));
  });

  it("the bell's list is left of the window's buttons on Windows and Linux, at the edge on a Mac and in a browser", async () => {
    const edge = async (platform: Parameters<typeof App>[0]["platform"]) => {
      const { unmount } = render(<App platform={platform} />);
      fireEvent.click(await screen.findByRole("button", { name: "Notifications" }));
      const at = document.querySelector(".notes")!.hasAttribute("data-edge");
      unmount();
      return at;
    };
    expect(await edge(desktop().platform)).toBe(false);
    expect(await edge({ ...desktop().platform, window: new FakeMacWindow() })).toBe(true);
    expect(await edge(browser().platform)).toBe(true);
  });

  it("nothing pops up over the open list, nor for the same news once it closes", () => {
    const notes = createNotes();
    render(<><Bell notes={notes} /><PopUps notes={notes} /></>);
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    act(() => { notes.add({ kind: "err", title: "2 clips failed" }); });
    expect(document.querySelector(".pop")).toBeNull();
    expect(within(screen.getByRole("dialog", { name: "Notifications" })).getByText("2 clips failed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Notifications, 1 new" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector(".pop")).toBeNull();
    act(() => { notes.add({ kind: "ok", title: "“Space Pirates” is ready." }); });
    expect(document.querySelectorAll(".pop")).toHaveLength(1);
  });
});

describe("In the app (AC3)", () => {
  const PROJECT = { id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "finding" as const, percent: 5 };
  it("a project that finishes while another screen is open pops up, with a button that opens it", async () => {
    const d = desktop();
    d.projects.rows = [PROJECT];
    d.projects.scripts.a = { characters: [], lines: [] };
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    await screen.findByRole("navigation", { name: "Settings sections" });
    act(() => d.projects.listeners.forEach((l) => l({ ...PROJECT, state: "ready", percent: null })));
    const pop = (await screen.findByText("“Space Pirates” is ready.")).closest<HTMLElement>(".pop")!;
    fireEvent.click(within(pop).getByRole("button", { name: "Edit" }));
    await waitFor(() => expect(screen.queryByRole("navigation", { name: "Settings sections" })).toBeNull());
  });

  it("with its screen open nothing pops up, but it's in the list", async () => {
    const d = desktop();
    d.projects.rows = [PROJECT];
    render(<App platform={d.platform} />);
    await screen.findByText("Space Pirates");
    act(() => d.projects.listeners.forEach((l) => l({ ...PROJECT, state: "ready", percent: null })));
    fireEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    expect(document.querySelector(".pop")).toBeNull();
    expect(within(screen.getByRole("dialog", { name: "Notifications" })).getByText("“Space Pirates” is ready.")).toBeTruthy();
  });
});
