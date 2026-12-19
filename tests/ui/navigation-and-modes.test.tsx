// DUB-25, third round (Jakub, 16 Dec): "opening local server locks me from picking different mode", "When
// switching views it would be nice to have a back arrow to go back to that other view. On browser the history
// back button should do that too (without refreshing the app)".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { browser, desktop, hostingDesktop, JAKUB } from "./fakes/platform";

const OPEN = { status: "open" as const, code: "KXR-428", joinLink: null, players: [] };
const btn = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const mode = (name: string) => within(screen.getByRole("radiogroup", { name: "Where to host" })).getByRole("radio", { name }) as HTMLButtonElement;
const h1 = (name: string) => screen.findByRole("heading", { level: 1, name });

describe("An empty party locks nothing (DUB-25)", () => {
  // DUB-36: the lobby has no mode switch; Close lobby leaves an empty party at once and Play offers both again.
  it("after Host party on the local server, Close lobby leaves the empty party without asking and Online can be picked", async () => {
    const d = hostingDesktop(JAKUB, "local");
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    await h1("Local server");
    fireEvent.click(btn("Start"));
    // Starting the server makes no lobby by itself (Jakub, 19 Dec 20:12).
    await screen.findByRole("button", { name: "Stop" });
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    fireEvent.click(await screen.findByRole("button", { name: "Host party" }));
    await waitFor(() => expect(d.host.started).toEqual(["ws://127.0.0.1:6767"]));
    act(() => d.host.emit(OPEN));
    await screen.findByRole("complementary", { name: "Party" });
    fireEvent.click(btn("Close lobby"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(d.host.leaves).toBe(1));
    fireEvent.click(await waitFor(() => mode("Online")));
    expect(d.hosting.saved.at(-1)).toBe("online");
    expect(mode("Online").getAttribute("aria-checked")).toBe("true");
  });

  it("the server stops with an empty party on it: the party is left first", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    render(<App platform={d.platform} />);
    act(() => d.host.emit(OPEN));
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    await h1("Local server");
    const stop = await screen.findByRole("button", { name: "Stop" }) as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
    fireEvent.click(stop);
    await waitFor(() => expect(d.server.stops).toBe(1));
    expect(d.host.leaves).toBe(1);
  });
});

describe("Back (DUB-25)", () => {
  it("no Back on the first view; after moving, Back returns to the view before", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    await h1("Play");
    fireEvent.click(btn("Back"));
    await h1("Settings");
    fireEvent.click(btn("Back"));
    await h1("Projects");
    await waitFor(() => expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true));
  });

  it("the window's history Back does the same, and Forward goes on again", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    act(() => history.back());
    await h1("Projects");
    act(() => history.forward());
    await h1("Settings");
  });

  it("in a browser: Back from the lobby goes to Join a party", async () => {
    const b = browser("KXR-428", "Ola");
    render(<App platform={b.platform} />);
    await screen.findByLabelText("Lobby code");
    act(() => b.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 2, hostName: "Jakub", people: [] }));
    await screen.findByRole("complementary", { name: "Party" });
    act(() => history.back());
    await screen.findByLabelText("Lobby code");
  });
});
