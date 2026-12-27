// DUB-196 (Jakub, 27 Dec): a lobby closes by itself when no game starts, "Notify players about it too"; names from "some
// allowed set of characters"; and "if the relay blocks to 8 people per game it should also be limited to that in GUI".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { hostNotes, playerNotes } from "../../client/ui/src/features/notifications/partyNotes";
import { MAX_PEOPLE } from "../../client/ui/src/features/profile/rules";
import { fitName } from "../../client/ui/src/features/projects/format";
import type { LobbyView, PlayerView, Project } from "../../client/ui/src/ports";
import { browser, desktop, FakeMic, FakeTakes, hostingDesktop, JAKUB, playDesktop } from "./fakes/platform";
import { hostParty, OPEN, startSolo } from "./fakes/play";

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const SOON = "No game has started, so the lobby closes within 5 minutes.";
const SOONER = "No game has started, so the lobby closes within a minute.";
const CLOSED = "The lobby closed because no game started for 15 minutes.";
const LETTERS = "Use only letters, numbers, spaces and simple punctuation.";

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ peer: i + 1, name: `P${i + 1}`, device: "desktop" as const, connected: true, inLobby: true }));
const pops = () => [...document.querySelectorAll(".pop .b")].map((e) => e.textContent);
const bar = () => [...document.querySelectorAll(".message")].map((e) => e.textContent);
const count = () => document.querySelector(".people-h .count")!.textContent;
const titles = (notes: { title: string }[]) => notes.map((n) => n.title);

async function hosting(where: "online" | "local" = "online") {
  const d = hostingDesktop(JAKUB, where);
  render(<App platform={d.platform} />);
  await hostParty(d.host);
  return d;
}
async function playing(view: Partial<PlayerView> = {}) {
  const d = browser();
  render(<App platform={d.platform} />);
  act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: people(1), ...view }));
  await screen.findByRole("button", { name: "Leave party" });
  return d;
}

describe("A lobby that waits for a game too long", () => {
  it("tells the host in the lobby, on the screen and in the status bar", async () => {
    const d = await hosting();
    expect(bar()).not.toContain(SOON);
    act(() => d.host.emit({ closesIn: 300 }));
    expect(pops()).toContain(SOON);
    expect(bar()).toContain(SOON);
    act(() => d.host.emit({ closesIn: 60 }));
    expect(pops()).toContain(SOONER);
    expect(pops()).not.toContain(SOON);
    act(() => d.host.emit({ closesIn: null }));
    expect(bar()).not.toContain(SOONER);
  });

  it("tells a player the same", async () => {
    const d = await playing();
    act(() => d.player.emit({ closesIn: 300 }));
    expect(pops()).toContain(SOON);
    expect(bar()).toContain(SOON);
  });

  it("says why it closed, to the player and on the host's Play", async () => {
    const d = await playing();
    act(() => d.player.emit({ status: "ended", ended: "lobby_closed", closesIn: 0 }));
    expect(bar()).toContain(CLOSED);
    cleanup();

    const h = await hosting();
    act(() => h.host.emit({ status: "closed", closesIn: 0 }));
    expect(await screen.findByText(`${CLOSED} Host a new party.`)).toBeTruthy();
  });

  it("is told once for each time the server says so, and not as an error", () => {
    const open = { ...OPEN, status: "open", players: [], closesIn: null } as unknown as LobbyView;
    const soon = { ...open, closesIn: 300 };
    expect(titles(hostNotes(open, soon))).toEqual([SOON]);
    expect(hostNotes(soon, { ...soon })).toEqual([]);
    expect(titles(hostNotes(soon, { ...open, closesIn: 60 }))).toEqual([SOONER]);
    expect(hostNotes(soon, open)).toEqual([]);
    expect(hostNotes(soon, { ...open, status: "closed", closesIn: 0 })).toMatchObject([{ kind: "warn", title: CLOSED }]);
    const joined = { status: "joined", code: "KXR-428", hostName: "Jakub", people: [], me: 1, closesIn: 60 } as unknown as PlayerView;
    expect(playerNotes(joined, { ...joined, status: "ended", closesIn: 0 })).toMatchObject([{ kind: "info", title: CLOSED }]);
    expect(playerNotes(joined, { ...joined, status: "ended", closesIn: null })).not.toMatchObject([{ title: CLOSED }]);
  });
});

// Jakub, 27 Dec: "a lobby should have lobby timer somewhere in a corner. when you hover over it it should warn you that its
// gonna end if you dont start a game".
describe("The lobby timer", () => {
  const timer = () => screen.queryByRole("button", { name: /^Lobby timer/ });
  const party = () => screen.getByRole("complementary", { name: "Party" });
  const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  afterEach(() => { vi.useRealTimers(); });

  it("counts down in the corner of the Party panel, also while another page is open", async () => {
    const d = await hosting();
    expect(timer()).toBeNull();
    vi.useFakeTimers();
    act(() => d.host.emit({ closesIn: 900 }));
    expect(party().querySelector(".phd")!.contains(timer())).toBe(true);
    expect(timer()!.textContent).toBe("15:00");
    pass(5_000);
    expect(timer()!.textContent).toBe("14:55");
    expect(pops()).toEqual([]);
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    pass(10_000);
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    expect(timer()!.textContent).toBe("14:45");
    act(() => d.host.emit({ closesIn: 300 }));
    expect(timer()!.querySelector("[data-soon]")).toBeTruthy();
    pass(400_000);
    expect(timer()!.textContent).toBe("0:00");
    act(() => d.host.emit({ closesIn: null }));
    expect(timer()).toBeNull();
  });

  it("warns the host on hover, and a player on a tap", async () => {
    const d = await hosting();
    act(() => d.host.emit({ closesIn: 900 }));
    fireEvent.pointerEnter(timer()!);
    expect(screen.getByRole("tooltip").textContent).toBe("The lobby closes when the time runs out. Start a game to keep it open.");
    fireEvent.pointerLeave(timer()!);
    expect(screen.queryByRole("tooltip")).toBeNull();
    cleanup();

    await playing({ closesIn: 900 });
    fireEvent.click(timer()!);
    expect(screen.getByRole("tooltip").textContent).toBe("The lobby closes when the time runs out, unless Jakub starts a game.");
  });

  it("the time the server sends every minute brings no more than the two notifications", () => {
    const at = (closesIn: number | null) => ({ ...OPEN, status: "open", players: [], closesIn }) as unknown as LobbyView;
    const heard = [null, 900, 840, 360, 300, 240, 180, 120, 60];
    expect(heard.slice(1).flatMap((s, i) => titles(hostNotes(at(heard[i]), at(s))))).toEqual([SOON, SOONER]);
  });
});

describe("What the server refuses", () => {
  it.each([
    ["too_many", "There are too many parties or players from your network on this server. Try again later."],
    ["server_full", "This server is full. Try again later."],
  ] as const)("the host reads why: %s", async (status, text) => {
    const d = hostingDesktop(JAKUB, "online");
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status } as Partial<LobbyView>);
    expect(await screen.findByText(text)).toBeTruthy();
  });
});

describe("8 people in a lobby", () => {
  it("is the server's own number", () => {
    const rules = readFileSync(resolve(__dirname, "../../shared/protocol/src/rules.rs"), "utf8");
    expect(rules).toContain(`MAX_PLAYERS: usize = ${MAX_PEOPLE};`);
  });

  it("shows how many of them are in, and when it's full", async () => {
    const d = await hosting();
    expect(count()).toBe("1 / 8");
    act(() => d.host.emit({ players: people(6) }));
    expect(count()).toBe("7 / 8");
    expect(bar()).not.toContain("The lobby is full.");
    act(() => d.host.emit({ players: people(7) }));
    expect(count()).toBe("8 / 8");
    expect(bar()).toContain("The lobby is full.");
  });

  it("isn't there alone", async () => {
    render(<App platform={{ ...playDesktop().platform, takes: new FakeTakes(), mic: new FakeMic() }} />);
    await startSolo();
    expect(count()).toBe("1");
  });
});

describe("Names of projects", () => {
  const PILOT: Project = { id: "a", name: "Pilot", lengthMs: 60_000, editedMs: 1, state: "ready", percent: null };

  it("New project says what a name can't have", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const box = within(screen.getByRole("dialog", { name: "New project" }));
    const name = box.getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "Pilot 🎬" } });
    expect(box.getByText(LETTERS)).toBeTruthy();
    expect(name.getAttribute("aria-invalid")).toBe("true");
    // Under its field: without this parent it was drawn below the window.
    expect(box.getByText(LETTERS).parentElement!.classList.contains("err-under")).toBe(true);
    fireEvent.change(name, { target: { value: "Zażółć gęślą: part 2 (new)!" } });
    expect(box.queryByText(LETTERS)).toBeNull();
  });

  it("Rename says so too, and doesn't save it", async () => {
    const d = desktop();
    d.projects.rows = [PILOT];
    render(<App platform={d.platform} />);
    const row = (await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr") as HTMLElement;
    fireEvent.contextMenu(row);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const box = within(screen.getByRole("dialog"));
    const save = box.getByRole("button", { name: "Rename" }) as HTMLButtonElement;
    fireEvent.change(box.getByRole("textbox"), { target: { value: "Pil\u202eot" } });
    expect(box.getByText(LETTERS)).toBeTruthy();
    expect(save.disabled).toBe(true);
    fireEvent.change(box.getByRole("textbox"), { target: { value: "Łódź" } });
    expect(save.disabled).toBe(false);
  });

  it("a video's title leaves out what isn't allowed", () => {
    expect(fitName("🎬 Space   Pirates ★ trailer\n#2")).toBe("Space Pirates trailer #2");
    expect(fitName("🎬🎬")).toBe("");
  });
});
