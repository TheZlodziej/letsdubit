// DUB-138: the lobby and Progress say what they left you to guess (findings 22 to 26, 31, 36, 37 and 43 of the tests of
// 24 December). Jakub, 25 Dec: "You can say that there is no projects in the list when someone tries to pick a project"
// and, for why a button is grey, "you can add this information in status bar".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { CastPart, ClipCount, LobbyView, PlayerView, Project, Role } from "../../client/ui/src/ports";
import { browser, desktopPlayer, FakeExport, FakeMic, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { hostParty, openPlay, openServerTab, pressHost, startSolo } from "./fakes/play";
import { choose } from "./fakes/select";

const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.getByRole("link", { name });
const bar = () => document.querySelector(".footer-status")?.textContent ?? "";
const pops = () => document.querySelector(".pops") as HTMLElement;
const project = (id: string, name: string): Project => ({ id, name, lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null });
const person = (peer: number, name: string, more = {}) => ({ peer, name, device: "browser", connected: true, ...more }) as LobbyView["players"][number];
const OLA = person(1, "Ola"), BEN = person(2, "Ben");
const SCRIPT = {
  characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#F57BBE" }],
  lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "b", startMs: 2000, endMs: 3000, text: "Go" }],
};
const host: CastPart = { kind: "host" }, original: CastPart = { kind: "original" };
const by = (name: string): CastPart => ({ kind: "player", name });
const IN: ClipCount = { sent: 1, failed: 0, total: 1 };
const cast = (v: CastPart, b: CastPart, kept = [0, 0], clips = [IN, IN]) =>
  [{ id: "v", part: v, clips: clips[0], kept: kept[0] }, { id: "b", part: b, clips: clips[1], kept: kept[1] }];

/** The lobby of an open party with Space Pirates picked. */
async function lobby(mode: "online" | "local" = "online") {
  const d = hostingDesktop(JAKUB, mode);
  const exporter = new FakeExport();
  d.projects.rows = [project("a", "Space Pirates")];
  d.projects.scripts.a = SCRIPT;
  render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic(), exporter }} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA, BEN] });
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
  return { ...d, exporter };
}

async function record(d: Awaited<ReturnType<typeof lobby>>, v: CastPart, b: CastPart) {
  act(() => d.host.emit({ cast: cast(v, b) }));
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  const ask = screen.queryByRole("alertdialog");
  if (ask) fireEvent.click(within(ask).getByRole("button", { name: "Start recording" }));
  // The rows come a moment later, once the project's lines are read.
  await within(await screen.findByRole("table", { name: "Progress" })).findByText("Vela");
}

async function end() {
  fireEvent.click(button("End recording"));
  const ask = screen.queryByRole("alertdialog");
  if (ask) fireEvent.click(within(ask).getByRole("button", { name: "End recording" }));
  await waitFor(() => expect(button("Export").disabled).toBe(false));
}

async function exportIt(d: { exporter: FakeExport }) {
  fireEvent.click(button("Export"));
  await waitFor(() => expect(d.exporter.finish).toBeTruthy());
  await act(async () => d.exporter.finish!("D:\\Dubbing\\Space Pirates"));
}

describe("Without a project (22)", () => {
  it.each(["a party", "singleplayer"])("the project list opens and says there are none: %s", async (what) => {
    const d = hostingDesktop(JAKUB, "online");
    render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic() }} />);
    if (what === "a party") await hostParty(d.host); else await startSolo();
    const field = screen.getByLabelText("Project") as HTMLButtonElement;
    expect(field.disabled).toBe(false);
    expect(field.textContent).toBe("Pick a project");
    expect(screen.queryByText("No projects yet")).toBeNull();
    fireEvent.click(field);
    const list = await screen.findByRole("listbox", { name: "Project" });
    await waitFor(() => expect(list.textContent).toBe("No projects yet"));
    fireEvent.click(within(list).getByText("No projects yet"));
    expect(field.textContent).toBe("Pick a project");
    // No way to make one from here (Jakub, 25 Dec: "Do not add that button anywhere").
    expect(screen.queryByRole("button", { name: "New project" })).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("a project that gets ready while the list is open takes the message's place", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [{ ...project("a", "Space Pirates"), state: "finding", percent: 10 }];
    render(<App platform={d.platform} />);
    await hostParty(d.host);
    fireEvent.click(screen.getByLabelText("Project"));
    await screen.findByText("No projects yet");
    act(() => { d.projects.update("a", { state: "ready", percent: null }); });
    expect(screen.queryByText("No projects yet")).toBeNull();
    expect(screen.getByRole("option", { name: "Space Pirates" })).toBeTruthy();
  });
});

describe("The status bar says why Start recording is off (23)", () => {
  it("while clips are being sent it says to whom, and not that everyone has a character", async () => {
    const d = await lobby();
    const none = { sent: 0, failed: 0, total: 1 };
    act(() => d.host.emit({ cast: cast(by("Ola"), by("Ben"), [0, 0], [none, none]) }));
    await waitFor(() => expect(bar()).toContain("Sending clips to Ola and Ben"));
    expect(button("Start recording").disabled).toBe(true);
    expect(bar()).not.toContain("Everyone has a character.");
    act(() => d.host.emit({ cast: cast(by("Ola"), by("Ben"), [0, 0], [IN, none]) }));
    expect(bar()).toContain("Sending clips to Ben");
    act(() => d.host.emit({ cast: cast(by("Ola"), by("Ben")) }));
    expect(bar()).toBe("Everyone has a character.");
    expect(button("Start recording").disabled).toBe(false);
  });

  it("clips that failed, and a player who is gone before getting theirs", async () => {
    const d = await lobby();
    act(() => d.host.emit({ cast: cast(by("Ola"), by("Ben"), [0, 0], [{ sent: 0, failed: 1, total: 1 }, IN]) }));
    await waitFor(() => expect(bar()).toContain("Failed to send some clips to Ola. Try again in Clips sent."));
    act(() => d.host.emit({ players: [{ ...OLA, connected: false }, BEN] }));
    expect(bar()).toContain("Waiting for Ola to come back");
    expect(bar()).not.toContain("Some clips");
  });

  it("a player's Record your lines and the host's Export too", async () => {
    const d = browser();
    render(<App platform={d.platform} />);
    act(() => d.player.emit({ ...JOINED, recording: false }));
    act(() => d.player.emit({ recording: true, clips: [{ character: "Vela", count: 0 }] }));
    await screen.findByRole("table", { name: "Progress" });
    expect(button("Record your lines").disabled).toBe(true);
    expect(bar()).toContain("Waiting for clips from the host.");
    act(() => d.player.emit({ clips: [{ character: "Vela", count: 1 }] }));
    expect(bar()).not.toContain("Waiting for clips");
  });

  it("Export with nothing included", async () => {
    const d = await lobby();
    await record(d, host, by("Ola"));
    await end();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Dubbed video/ }));
    expect(button("Export").disabled).toBe(true);
    expect(bar()).toContain("Include something first.");
  });
});

describe("Hosting on a server that is slow or down (31)", () => {
  it("says Connecting… until it answers, and can't start before", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [project("a", "Space Pirates")];
    d.projects.scripts.a = SCRIPT;
    render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic() }} />);
    await openPlay();
    await pressHost(d.host);
    await screen.findByRole("complementary", { name: "Party" });
    expect(bar()).toContain("Connecting…");
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    expect(button("Start recording").disabled).toBe(true);
    act(() => d.host.emit({ status: "open", code: "KXR-428" }));
    expect(bar()).not.toContain("Connecting…");
    expect(button("Start recording").disabled).toBe(false);
  });
});

const role = (name: string, playedBy: string | null, kept = 0): Role => ({ name, colour: "#A98BFF", lines: 1, playedBy, kept });
const JOINED: Partial<PlayerView> = { status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", people: [OLA, BEN], recording: false, hostInLobby: true,
  roles: [role("Vela", "Ola"), role("Bolt", "Ben"), role("Rook", "Marek")] };

/** A player in the browser or the app, on Progress. */
async function playing(where: string, roles = JOINED.roles!) {
  const d = where === "browser" ? browser() : desktopPlayer();
  render(<App platform={d.platform} />);
  if (where === "desktop") await screen.findByRole("link", { name: "Play" });
  act(() => d.player.emit({ ...JOINED, roles }));
  act(() => d.player.emit({ recording: true, hostInLobby: false }));
  await screen.findByRole("table", { name: "Progress" });
  return d;
}

describe.each(["browser", "desktop"])("A player, %s", (where) => {
  it("without a character hears that they can play in the next game (24)", async () => {
    const d = await playing(where, [role("Vela", null), role("Bolt", "Ben")]);
    const said = "You have no character in this game. You can play in the next one.";
    expect(bar()).toContain(said);
    expect(bar()).toContain("Waiting for Ben.");
    // Given one after all.
    act(() => d.player.emit({ roles: [role("Vela", "Ola"), role("Bolt", "Ben")] }));
    expect(bar()).not.toContain(said);
  });

  it("hears who is still recording once their lines are done, then what comes next (43)", async () => {
    const d = await playing(where);
    expect(bar()).toBe("");
    act(() => d.player.emit({ roles: [role("Vela", "Ola", 1), role("Bolt", "Ben"), role("Rook", "Marek"), role("Extra", "Ben")] }));
    expect(bar()).toBe("You're done. Waiting for Ben and Marek.");
    act(() => d.player.emit({ roles: [role("Vela", "Ola", 1), role("Bolt", "Ben", 1), role("Rook", "Marek", 1)] }));
    expect(bar()).toBe("Everyone is done. Waiting for Marek to end the recording.");
  });

  it("hears that the host is back in the lobby, with Back to lobby (25)", async () => {
    const d = await playing(where);
    act(() => d.player.emit({ recording: false }));
    await screen.findByText("Waiting for the host to export.");
    expect(pops().textContent).not.toContain("back in the lobby");
    act(() => d.player.emit({ hostInLobby: true }));
    expect(pops().textContent).toContain("Marek is back in the lobby.");
    fireEvent.click(within(pops()).getByRole("button", { name: "Back to lobby" }));
    await screen.findByRole("complementary", { name: "Party" });
  });

  it("isn't told so when the game was cancelled, which takes them to the lobby itself", async () => {
    const d = await playing(where);
    act(() => d.player.emit({ recording: false, cancelled: true }));
    act(() => d.player.emit({ hostInLobby: true }));
    expect(pops().textContent).not.toContain("back in the lobby");
  });

  it("in the lobby hears that the dubbed video is ready, with Watch (26)", async () => {
    const d = await playing(where);
    act(() => d.player.emit({ recording: false }));
    fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
    await screen.findByRole("complementary", { name: "Party" });
    act(() => d.player.emit({ result: { got: 0, of: 2 } }));
    expect(pops().textContent).not.toContain("The dubbed video is ready");
    act(() => d.player.emit({ result: { got: 2, of: 2 } }));
    expect(pops().textContent).toContain("The dubbed video is ready");
    fireEvent.click(within(pops()).getByRole("button", { name: "Watch" }));
    await screen.findByRole("complementary", { name: "Download" });
  });

  it("on Result nothing pops up about the video, and Watch from an older game leads to the lobby", async () => {
    const d = await playing(where);
    act(() => d.player.emit({ recording: false, result: { got: 0, of: 2 } }));
    await screen.findByRole("complementary", { name: "Download" });
    act(() => d.player.emit({ result: { got: 2, of: 2 } }));
    expect(pops().textContent).not.toContain("The dubbed video is ready");
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    act(() => d.player.emit({ result: null, recording: true }));
    await screen.findByRole("table", { name: "Progress" });
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Watch" }));
    await screen.findByRole("complementary", { name: "Party" });
  });
});

describe("The host's Progress says what comes next (43)", () => {
  it("who is left once the host's lines are done, then to end the recording", async () => {
    const d = await lobby();
    await record(d, host, by("Ola"));
    expect(bar()).toBe("");
    act(() => d.host.emit({ cast: cast(host, by("Ola"), [1, 0]) }));
    expect(bar()).toBe("You're done. Waiting for Ola.");
    act(() => d.host.emit({ cast: cast(host, by("Ola"), [1, 1]) }));
    expect(bar()).toBe("Everyone is done. End recording to get the video.");
    expect(pops().textContent).not.toContain("Everyone is done");
  });

  it("a host without a character reads so (24)", async () => {
    const d = await lobby();
    await record(d, by("Ola"), original);
    expect(bar()).toContain("You have no character in this game. You can play in the next one.");
    expect(bar()).toContain("Waiting for Ola.");
  });

  it("on another screen a notification says that everyone is done, with Progress", async () => {
    const d = await lobby();
    await record(d, host, by("Ola"));
    fireEvent.click(button("Record your lines"));
    await screen.findByRole("navigation", { name: "Your lines" });
    act(() => d.host.emit({ cast: cast(host, by("Ola"), [1, 1]) }));
    expect(pops().textContent).toContain("Everyone is done");
    fireEvent.click(within(pops()).getByRole("button", { name: "Progress" }));
    await screen.findByRole("table", { name: "Progress" });
  });
});

describe("The players are told where the host is (25)", () => {
  it("out of the lobby from the game's start, back in it with Back to lobby", async () => {
    const d = await lobby();
    await waitFor(() => expect(d.host.inLobby.at(-1)).toBe(true));
    await record(d, host, by("Ola"));
    expect(d.host.inLobby.at(-1)).toBe(false);
    await end();
    await exportIt(d);
    // A look at Settings isn't going back.
    fireEvent.click(link("Settings"));
    fireEvent.click(button("Back"));
    expect(d.host.inLobby.at(-1)).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
    await waitFor(() => expect(d.host.inLobby.at(-1)).toBe(true));
  });
});

describe("Close lobby (36)", () => {
  const close = async () => { fireEvent.click(link("Play")); fireEvent.click(await screen.findByRole("button", { name: "Close lobby" })); };

  it("warns about the takes before the export, not after it", async () => {
    const d = await lobby();
    await record(d, host, by("Ola"));
    act(() => d.host.emit({ cast: cast(host, by("Ola"), [0, 1]) }));
    await end();
    await close();
    expect((await screen.findByRole("alertdialog", { name: "Close the lobby?" })).textContent).toContain("The game's takes are lost.");
    fireEvent.click(button("Cancel"));
    fireEvent.click(link("Result"));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    await exportIt(d);
    await close();
    const ask = await screen.findByRole("alertdialog", { name: "Close the lobby?" });
    expect(ask.textContent).toContain("Ola and Ben will be disconnected.");
    expect(ask.textContent).not.toContain("takes");
  });

  it("doesn't ask at all once it is exported and nobody is in the party", async () => {
    const d = await lobby();
    await record(d, host, by("Ola"));
    await end();
    await exportIt(d);
    act(() => d.host.emit({ players: [] }));
    await close();
    await waitFor(() => expect(d.host.leaves).toBe(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("Remove on the Local server page asks first (37)", () => {
  async function ask(role: "player" | "connecting" = "player") {
    const d = await lobby("local");
    act(() => d.host.emit({ cast: cast(by("Ola"), original) }));
    d.server.state = { ...d.server.state, people: [{ id: 7, name: role === "player" ? "Ola" : "", role, device: "browser", address: "192.168.1.31", since: Date.now() }] };
    await openServerTab();
    fireEvent.click(await screen.findByRole("button", { name: /^More for/ }, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove" }));
    return d;
  }

  it("says what happens, as Remove in the lobby does, and Cancel keeps them", async () => {
    const d = await ask();
    const dialog = await screen.findByRole("alertdialog", { name: "Remove Ola from the party?" });
    expect(dialog.textContent).toContain("Ola will have to join again to come back. Ola's characters go back to the original voice.");
    expect(document.activeElement?.textContent).toBe("Cancel");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.server.disconnected).toEqual([]);
  });

  it("Remove player does it", async () => {
    const d = await ask();
    fireEvent.click(await screen.findByRole("button", { name: "Remove player" }));
    await waitFor(() => expect(d.server.disconnected).toEqual([7]));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("someone who hasn't joined yet has nothing to lose, so there is no question", async () => {
    const d = await ask("connecting");
    await waitFor(() => expect(d.server.disconnected).toEqual([7]));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

// Found trying it: beside Back to lobby there was only room for "Kai is back i…".
describe("A notification in the corner", () => {
  it("shows all of its title and text, on as many lines as they take", async () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    for (const name of ["pop-title", "note-text", "pop .note-text"]) {
      const rule = new RegExp(`^\\.${name}\\{([^}]*)\\}`, "m").exec(css)?.[1] ?? "";
      expect(rule, name).not.toBe("");
      expect(rule, name).not.toMatch(/nowrap|line-clamp|overflow:hidden/);
    }
    const d = await playing("browser");
    act(() => d.player.emit({ recording: false }));
    act(() => d.player.emit({ hostInLobby: true }));
    const title = within(pops()).getByText("Marek is back in the lobby.");
    expect(title.classList.contains("pop-title")).toBe(true);
    expect(title.classList.contains("cut")).toBe(false);
    expect([...pops().querySelectorAll(".cut")]).toEqual([]);
  });

  // Jakub, 25 Dec, on the web: "when the project when back to lobby and host exported, the player gets no notification".
  // It came while he exported in the app, and was gone 5 seconds later, before he was back on the page.
  describe("that comes while you're in another window", () => {
    let there = false, hidden = false;
    const go = (to: { there: boolean; hidden?: boolean }) => act(() => {
      ({ there, hidden = false } = to);
      window.dispatchEvent(new Event(there ? "focus" : "blur"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

    it.each([["behind it", false], ["minimised or in another tab", true]])("is still there when you're back, for 5 seconds (page %s)", async (_, away) => {
      vi.spyOn(document, "hasFocus").mockImplementation(() => there);
      vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
      there = true;
      const d = await playing("browser");
      act(() => d.player.emit({ recording: false }));
      fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
      await screen.findByRole("complementary", { name: "Party" });
      vi.useFakeTimers();
      go({ there: false, hidden: away });
      act(() => d.player.emit({ result: { got: 0, of: 1 } }));
      act(() => d.player.emit({ result: { got: 1, of: 1 } }));
      wait(60_000);
      expect(pops().textContent).toContain("The dubbed video is ready");
      go({ there: true });
      wait(4_000);
      expect(pops().textContent).toContain("The dubbed video is ready");
      wait(1_000);
      expect(pops().textContent).not.toContain("The dubbed video is ready");
    });
  });
});
