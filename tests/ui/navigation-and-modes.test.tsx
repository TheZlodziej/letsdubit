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
  it("after the server made a code, another mode can be picked; the empty party is left", async () => {
    const d = hostingDesktop(JAKUB, "local");
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    await h1("Local server");
    fireEvent.click(btn("Start"));
    await waitFor(() => expect(d.host.started).toEqual(["ws://127.0.0.1:6767"]));
    act(() => d.host.emit(OPEN));
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    await screen.findByRole("radiogroup", { name: "Where to host" });
    expect(mode("Online").disabled).toBe(false);
    fireEvent.click(mode("Online"));
    await waitFor(() => expect(d.host.leaves).toBe(1));
    expect(d.hosting.saved.at(-1)).toBe("online");
    expect(mode("Online").getAttribute("aria-checked")).toBe("true");
  });

  it("picking the mode you're in leaves nothing", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    act(() => d.host.emit(OPEN));
    fireEvent.click(mode("Local"));
    expect(d.host.leaves).toBe(0);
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
    fireEvent.click(screen.getByRole("link", { name: "Host a party" }));
    await screen.findByRole("complementary", { name: "Lobby" });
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
    await screen.findByRole("complementary", { name: "Lobby" });
    act(() => history.back());
    await screen.findByLabelText("Lobby code");
  });
});
