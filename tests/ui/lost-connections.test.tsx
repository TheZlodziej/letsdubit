// DUB-121: a party isn't thrown away by Stop on the Local server page (finding 152) or by another project (153).
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { CastPart, LobbyView, Project } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

const OLA = { peer: 1, name: "Ola", device: "browser", connected: true, inLobby: true } as LobbyView["players"][number];
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.getByRole("link", { name });
const row = (id: string, name: string): Project => ({ id, name, lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null });

/** A party that records Space Pirates, with Ola playing Vela. */
async function recording(mode: "online" | "local") {
  const d = hostingDesktop(JAKUB, mode);
  const takes = new FakeTakes();
  const exporter = new FakeExport();
  d.projects.rows = [row("a", "Space Pirates"), row("b", "Moon Base")];
  for (const id of ["a", "b"]) d.projects.scripts[id] = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
  render(<App platform={{ ...d.platform, takes, mic: new FakeMic(), exporter }} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(document.querySelector('[data-character="Vela"]')).toBeTruthy());
  act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "player", name: "Ola" } as CastPart, clips: { sent: 1, failed: 0, total: 1 }, kept: 1 }] }));
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  await screen.findByRole("table", { name: "Progress" });
  return { ...d, takes, exporter };
}

/** The recording ended: Result has a game that isn't exported. */
async function ended(mode: "online" | "local") {
  const d = await recording(mode);
  fireEvent.click(button("End recording"));
  await waitFor(() => expect(button("Export").disabled).toBe(false));
  return d;
}

const openServer = async () => {
  fireEvent.click(await screen.findByRole("link", { name: /Local server/ }));
  await screen.findByRole("heading", { name: "Local server" });
};

describe("Stop on the Local server page", () => {
  it("asks before it throws away a game that isn't exported, also with nobody connected", async () => {
    const d = await ended("local");
    act(() => d.host.emit({ players: [] }));
    await openServer();
    fireEvent.click(button("Stop"));
    const ask = await screen.findByRole("alertdialog", { name: "Stop the server?" });
    expect(ask.textContent).toContain("The game's takes are lost.");
    expect(ask.textContent).not.toContain("disconnected");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(d.host.view.status).toBe("open");
    expect(link("Result")).toBeTruthy();
    fireEvent.click(button("Stop"));
    fireEvent.click(await screen.findByRole("button", { name: "Stop the server" }));
    await waitFor(() => expect(d.host.view.status).not.toBe("open"));
    // The game ends with it: the next party starts without this one's Result.
    await waitFor(() => expect(screen.queryByRole("link", { name: "Result" })).toBeNull());
    expect(d.takes.calls).toContain("end");
  });

  it("doesn't mention takes once the game is exported", async () => {
    const d = await ended("local");
    act(() => d.host.emit({ players: [] }));
    fireEvent.click(button("Export"));
    await waitFor(() => expect(d.exporter.finish).toBeTruthy());
    await act(async () => d.exporter.finish!("D:\\Dubbing\\Space Pirates"));
    await openServer();
    fireEvent.click(button("Stop"));
    await waitFor(() => expect(d.host.view.status).not.toBe("open"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("Another project during a recording", () => {
  it("can't be picked in the lobby; it can once the recording ended", async () => {
    const d = await recording("online");
    fireEvent.click(link("Result"));
    await waitFor(() => expect(button("Export")).toBeTruthy());
    fireEvent.click(screen.getByRole("link", { name: /Lobby/ }));
    await screen.findByRole("main", { name: "Cast" });
    await waitFor(() => expect(screen.getByLabelText("Project").textContent).toContain("Space Pirates"));
    expect((screen.getByLabelText("Project") as HTMLButtonElement).disabled).toBe(true);
    act(() => d.host.emit({ recording: false }));
    expect((screen.getByLabelText("Project") as HTMLButtonElement).disabled).toBe(false);
  });

  it("isn't switched by Host party in Projects", async () => {
    await recording("online");
    fireEvent.click(link("Result"));
    await waitFor(() => expect(button("Export")).toBeTruthy());
    fireEvent.click(link("Projects"));
    fireEvent.click(await screen.findByRole("button", { name: "More for Moon Base" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Host party" }));
    await waitFor(() => expect(screen.getByLabelText("Project").textContent).toContain("Space Pirates"));
  });
});
