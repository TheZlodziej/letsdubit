// DUB-152: clearer screens and wording (findings 42, 100, 109, 111 to 114 of the tests of 24 December). 108 is in
// clearer-lobby.test.tsx, 111 also in consistent-names.test.ts.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { hostNotes } from "../../client/ui/src/features/notifications/partyNotes";
import type { CastPart, LobbyView, Project } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeTakes, hostingDesktop, JAKUB, playDesktop } from "./fakes/platform";
import { card, hostParty, openPlay, startSolo } from "./fakes/play";
import { choose } from "./fakes/select";

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const title = () => document.querySelector(".titlebar-title")!.textContent;
const bar = () => document.querySelector(".footer-status")?.textContent ?? "";
const pops = () => document.querySelector(".pops")!;
const project: Project = { id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null };
const OLA = { peer: 1, name: "Ola", device: "browser", connected: true } as LobbyView["players"][number];
const SCRIPT = {
  characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#F57BBE" }],
  lines: [
    { id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "v", startMs: 1000, endMs: 2000, text: "You" },
    { id: "3", character: "b", startMs: 2000, endMs: 3000, text: "Go" }, { id: "4", character: "b", startMs: 3000, endMs: 4000, text: "Now" },
  ],
};
const IN = { sent: 2, failed: 0, total: 2 };
const host: CastPart = { kind: "host" }, ola: CastPart = { kind: "player", name: "Ola" };
const cast = (v: CastPart, kept: [number, number]) => [{ id: "v", part: v, clips: IN, kept: kept[0] }, { id: "b", part: ola, clips: IN, kept: kept[1] }];

/** A party being recorded: Ola is Bolt, `v` is Vela. */
async function recording(v: CastPart, mode: "online" | "local" = "online") {
  const d = hostingDesktop(JAKUB, mode);
  d.projects.rows = [project];
  d.projects.scripts.a = SCRIPT;
  render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic(), exporter: new FakeExport() }} />);
  await hostParty(d.host, { status: "open", code: "HCE-346", joinLink: null, players: [OLA] });
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
  act(() => d.host.emit({ cast: cast(v, [0, 0]) }));
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  await within(await screen.findByRole("table", { name: "Progress" })).findByText("Vela");
  return d;
}

describe("Progress shows what to do next (42)", () => {
  const bright = () => [...document.querySelectorAll(".footer .btn.pri")].map((b) => b.textContent);
  const status = (n: string) => within(screen.getByRole("row", { name: n })).getAllByRole("cell").at(-1)!.textContent;

  // Changed by Jakub, 26 Dec: End recording is red while lines are missing (DUB-195). And 1 Jan: "record your lines should
  // be primary for the host too (if he has lines) and preview if he doesn't. When you record all the lines the primary
  // should be preview and not record your lines anymore" (DUB-209).
  it("Record your lines is the bright button until the host is done, then Play your takes, and End recording once everyone is", async () => {
    const d = await recording(host);
    expect(bright()).toEqual(["Record your lines"]);
    act(() => d.host.emit({ cast: cast(host, [1, 2]) }));
    expect(bright()).toEqual(["Record your lines"]);
    act(() => d.host.emit({ cast: cast(host, [2, 0]) }));
    expect(bright()).toEqual(["Play your takes"]);
    act(() => d.host.emit({ cast: cast(host, [2, 2]) }));
    // Jakub, 1 Jan: "when everyone finishes recording then the end recording should be primary (for host) not play your takes".
    expect(bright()).toEqual(["End recording"]);
    expect(button("Record your lines")).toBeTruthy();
  });

  // Jakub, 1 Jan: "We don't want to play everyone's takes, just yours so you can check quickly all your recorded lines".
  // "the buttons should be the same, just disabled".
  it("a host without a character has the same buttons, with nothing to play or record", async () => {
    const d = await recording(ola);
    expect(bright()).toEqual([]);
    act(() => d.host.emit({ cast: cast(ola, [2, 2]) }));
    expect(bright()).toEqual(["End recording"]);
    expect([button("Play your takes").disabled, button("Record your lines").disabled]).toEqual([true, true]);
    expect(screen.queryByRole("button", { name: /everyone/ })).toBeNull();
  });

  it("everyone is To record until their first take", async () => {
    const d = await recording(host);
    expect([status("Vela"), status("Bolt")]).toEqual(["To record", "To record"]);
    act(() => d.host.emit({ cast: cast(host, [1, 0]) }));
    expect([status("Vela"), status("Bolt")]).toEqual(["Recording", "To record"]);
    act(() => d.host.emit({ cast: cast(host, [2, 1]) }));
    expect([status("Vela"), status("Bolt")]).toEqual(["Done", "Recording"]);
  });
});

describe("Use default clears the error too (100)", () => {
  it("a server that couldn't be reached is no longer red, nor in the status bar", async () => {
    const d = playDesktop({ profile: { ...JAKUB, relayUrl: "wss://gone.example.net" } });
    render(<App platform={d.platform} />);
    await openPlay();
    fireEvent.click(card("Host a party").getByRole("button", { name: "Host party" }));
    await waitFor(() => expect(d.host.starts).toBe(1));
    act(() => d.host.emit({ status: "unreachable" }));
    const server = await card("Host a party").findByLabelText("Server") as HTMLInputElement;
    expect(bar()).toContain("Failed to reach this server");
    fireEvent.click(card("Host a party").getAllByRole("button", { name: "Use default" })[0]);
    expect(server.value).toBe("wss://relay.example.net/relay");
    expect(server.getAttribute("aria-invalid")).toBeNull();
    expect(bar()).not.toContain("Failed to reach this server");
  });
});

describe("The title names the page (113)", () => {
  it("in a party: Lobby and its code, Progress, Record, Result", async () => {
    await recording(host);
    expect(title()).toBe("Progress");
    fireEvent.click(button("Record your lines"));
    await waitFor(() => expect(title()).toBe("Record"));
    fireEvent.click(screen.getByRole("link", { name: "Record" }));
    fireEvent.click(await screen.findByRole("button", { name: "End recording" }));
    const ask = screen.queryByRole("alertdialog");
    if (ask) fireEvent.click(within(ask).getByRole("button", { name: "End recording" }));
    await waitFor(() => expect(title()).toBe("Result"));
  });
});

describe("Words that misled (112, 114)", () => {
  it("one player goes back to the lobby", async () => {
    await recording(host);
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    expect((await screen.findByRole("alertdialog")).textContent).toContain("Ola goes back to the lobby.");
  });

  it("a Local lobby's messages don't name a code nobody sees; an Online one's do", async () => {
    const at = (players: LobbyView["players"]): LobbyView => ({ status: "open", code: "HCE-346", joinLink: null, players });
    expect(hostNotes(at([]), at([OLA]))[0].text).toBe("Lobby HCE-346");
    const d = await recording(host, "local");
    act(() => d.host.emit({ players: [] }));
    await waitFor(() => expect(pops().textContent).toContain("Ola left"));
    expect(pops().textContent).not.toContain("HCE-346");
  });

  it("an empty Library doesn't speak of parties", async () => {
    render(<App platform={playDesktop().platform} />);
    await openPlay();
    fireEvent.click(screen.getByRole("link", { name: "Library" }));
    expect(await screen.findByText("Exported videos show up here.")).toBeTruthy();
  });

  it("alone, the title is Singleplayer", async () => {
    const d = playDesktop();
    d.projects.rows = [project];
    d.projects.scripts.a = SCRIPT;
    render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic() }} />);
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(button("Start recording").disabled).toBe(false));
    fireEvent.click(button("Start recording"));
    await waitFor(() => expect(title()).toBe("Singleplayer"));
  });
});
