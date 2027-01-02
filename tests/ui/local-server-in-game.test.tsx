// B53 (1 Jan): in a Local game, Local server in the sidebar only offered to cancel the game, so the host couldn't see the
// address or who is connected (DUB-212).
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

afterEach(cleanup);

const link = (name: string) => screen.getByRole("link", { name });
const title = () => screen.queryByRole("heading", { name: "Local server", level: 1 });

async function localGame() {
  const d = hostingDesktop(JAKUB, "local");
  const takes = new FakeTakes();
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
  render(<App platform={{ ...d.platform, takes }} />);
  await hostParty(d.host);
  await choose(() => screen.getByLabelText("Project"), "a");
  act(() => d.host.emit({ players: [{ peer: 2, name: "Ola", device: "browser", connected: true }], cast: [{ id: "v", part: { kind: "player", name: "Ola" } }] }));
  const start = screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement;
  await waitFor(() => expect(start.disabled).toBe(false));
  fireEvent.click(start);
  const ask = screen.queryByRole("alertdialog", { name: "Start recording?" });
  if (ask) fireEvent.click(within(ask).getByRole("button", { name: "Start recording" }));
  await screen.findByRole("button", { name: "End recording" });
  d.server.state = { ...d.server.state, people: [{ id: 2, name: "Ola", role: "player", device: "browser", address: "192.168.1.34", since: Date.now() }] };
  return { ...d, takes };
}

async function openServer() {
  fireEvent.click(link("Local server"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await waitFor(() => expect(title()).toBeTruthy());
}

describe("Local server during a Local game (DUB-212)", () => {
  it("opens without asking, shows the address and who is connected, and the game goes on", async () => {
    const d = await localGame();
    await openServer();
    expect(screen.getByText("192.168.1.20:6767")).toBeTruthy();
    expect(await screen.findByText("192.168.1.34")).toBeTruthy();
    expect(d.host.cancels).toBe(0);
    expect(d.takes.calls.at(-1)).toBe("start");
    fireEvent.click(link("Record"));
    expect(screen.getByRole("button", { name: "End recording" })).toBeTruthy();
  });

  it("Back leads to Progress again", async () => {
    await localGame();
    await openServer();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("button", { name: "End recording" })).toBeTruthy();
  });

  it.each(["Play", "Projects", "Library", "Settings"])("%s from there asks before the game is cancelled", async (name) => {
    const d = await localGame();
    await openServer();
    fireEvent.click(link(name));
    const ask = screen.getByRole("alertdialog", { name: "Cancel the game?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Keep recording" }));
    expect(title()).toBeTruthy();
    expect(d.host.cancels).toBe(0);
    fireEvent.click(link(name));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel the game" }));
    await waitFor(() => expect(d.host.cancels).toBe(1));
    expect(title()).toBeNull();
  });

  it("Stop says that the takes are lost, and then ends the game and the lobby", async () => {
    const d = await localGame();
    // Without a take nothing is lost (DUB-217).
    act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "player", name: "Ola" }, kept: 1, takes: 1 }] }));
    await openServer();
    await screen.findByText("192.168.1.34");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    const ask = screen.getByRole("alertdialog", { name: "Stop the server?" });
    expect(ask.textContent).toContain("Ola will be disconnected. The game's takes are lost.");
    fireEvent.click(within(ask).getByRole("button", { name: "Stop the server" }));
    await waitFor(() => expect(d.server.stops).toBe(1));
    expect(await screen.findByRole("button", { name: "Host party" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Record" })).toBeNull();
  });
});
