// DUB-22: where to host (Jakub, 16 Dec): "No need for any server - you are playing on your
// own [default option]", "local server that you can start in (new) tab ... start the local
// server on selected port, see users connected and disconnect them", "relay server ... enter
// a url, but you can revert it to the default one", "Connection status should not appear on
// the bar anymore", "debug logs on self-hosted one ... a button that shows logs".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { browser, desktopPlayer, hostingDesktop, JAKUB, PLAYER_IDLE, playDesktop } from "./fakes/platform";
import { card, openPlay, openServerTab, pressHost } from "./fakes/play";

const OPEN = { status: "open" as const, code: "KXR-428", joinLink: null, players: [] };
const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const where = () => screen.getByRole("radiogroup", { name: "Where to host" });
const mode = (name: string) => within(where()).getByRole("radio", { name });
const panel = () => screen.getByRole("complementary", { name: "Party" });

// Where to host is the Host card's switch since DUB-36; Singleplayer has its own card.
async function openHost(d: { platform: ReturnType<typeof hostingDesktop>["platform"] }) {
  render(<App platform={d.platform} />);
  await openPlay();
  await screen.findByRole("radiogroup", { name: "Where to host" });
}

describe("Where to host (DUB-22)", () => {
  it("AC1: Online is picked the first time; the choice is remembered", async () => {
    const d = hostingDesktop();
    await openHost(d);
    expect(mode("Online").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(mode("Local"));
    expect(d.hosting.saved).toEqual(["local"]);
  });

  it("the Host card's modes are Online and Local; Singleplayer is a card of its own (DUB-36)", async () => {
    await openHost(playDesktop());
    expect(within(where()).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Online", "Local"]);
    expect(screen.getByRole("region", { name: "Singleplayer" })).toBeTruthy();
  });

  it("AC1: opens on the remembered choice", async () => {
    await openHost(hostingDesktop(JAKUB, "local"));
    expect(mode("Local").getAttribute("aria-checked")).toBe("true");
  });

  it("AC2: Online shows the server address; Use default puts back the deployment's; Host party uses it and keeps it", async () => {
    const d = hostingDesktop(JAKUB, "online");
    await openHost(d);
    const field = screen.getByLabelText("Server") as HTMLInputElement;
    expect(field.value).toBe(JAKUB.relayUrl);
    fireEvent.click(card("Host a party").getAllByRole("button", { name: "Use default" })[0]);
    await waitFor(() => expect(field.value).toBe("wss://relay.example.net/relay"));
    fireEvent.click(btn("Host party"));
    // The address is saved first, then hosting starts on it (DUB-37).
    await waitFor(() => expect(d.host.started).toEqual(["wss://relay.example.net/relay"]));
    await waitFor(() => expect(d.profile.saved.at(-1)?.relayUrl).toBe("wss://relay.example.net/relay"));
  });

  it("AC2: without a server address and without a default, Host party is off", async () => {
    const d = hostingDesktop({ ...JAKUB, relayUrl: "" }, "online");
    d.platform.defaultRelay = async () => "";
    await openHost(d);
    expect((screen.getByLabelText("Server") as HTMLInputElement).value).toBe("");
    expect(btn("Host party").disabled).toBe(true);
    // "The host a party server is missing 'use default' revert button" (Jakub, 19 Dec 19:55): always there, off without a default.
    const revert = card("Host a party").getAllByRole("button", { name: "Use default" }) as HTMLButtonElement[];
    expect(revert).toHaveLength(2);
    expect(revert[0].disabled).toBe(true);
  });

  it("AC2: a wrong address says why and keeps Host party off", async () => {
    await openHost(hostingDesktop(JAKUB, "online"));
    fireEvent.change(screen.getByLabelText("Server"), { target: { value: "ws://2001:db8::7:7777" } });
    expect(screen.getByText("Put an IPv6 address in square brackets, like ws://[2001:db8::7]:7777")).toBeTruthy();
    expect(btn("Host party").disabled).toBe(true);
  });

  // AC3 and AC4 (Open Local server, the tab's Start and its port) went with DUB-50: local-party-server.test.tsx.

  // DUB-31: a local lobby has no code; it is opened, and shows the address players join (local-multiplayer.test.tsx).
  it("AC5: with the local server running, Host party makes the lobby on it", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    await openHost(d);
    await pressHost(d.host);
    expect(d.host.started).toEqual(["ws://127.0.0.1:7777"]);
  });

  it("AC6: lists who is connected and disconnects them", async () => {
    const d = hostingDesktop();
    await d.server.start(7777);
    d.server.state.people = [
      { id: 1, name: "Jakub", role: "host", device: "desktop", address: "127.0.0.1", since: Date.now() - 60_000 },
      { id: 2, name: "Ola", role: "player", device: "browser", address: "192.168.1.31", since: Date.now() - 5_000 },
    ];
    render(<App platform={d.platform} />);
    await openServerTab();
    const list = await screen.findByRole("table", { name: "Connected" });
    expect(within(list).getByText("Ola")).toBeTruthy();
    expect(within(list).getByText("192.168.1.31")).toBeTruthy();
    // The device is a grey icon, the address alone under the name (Jakub, 17 Dec 20:24).
    expect(within(list).getByRole("img", { name: "Browser" })).toBeTruthy();
    expect(within(list).queryByText("Browser")).toBeNull();
    expect(within(list).getByText("Jakub (host)")).toBeTruthy();
    // From the row's ⋮ menu (Jakub, 17 Dec 19:53 mock).
    fireEvent.click(btn("More for Ola"));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Disconnect" }));
    // It asks first (DUB-138).
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect player" }));
    await waitFor(() => expect(d.server.disconnected).toEqual([2]));
    await waitFor(() => expect(within(list).queryByText("Ola")).toBeNull());
  });

  it("AC7: the server's log shows; Copy logs and Clear", async () => {
    const d = hostingDesktop();
    await d.server.start(7777);
    const at = new Date(2026, 11, 16, 16, 1, 5).getTime();
    d.server.lines = [{ at, text: "Connected 192.168.1.31" }, { at: at + 1000, text: "Ola joined KXR-428" }];
    render(<App platform={d.platform} />);
    await openServerTab();
    const log = await screen.findByRole("log", { name: "Server log" });
    await within(log).findByText("Ola joined KXR-428");
    expect(log.textContent).toContain("16:01:05");
    fireEvent.click(btn("Copy logs"));
    await waitFor(() => expect(d.clipboard.text).toBe("16:01:05 Connected 192.168.1.31\n16:01:06 Ola joined KXR-428"));
    fireEvent.click(btn("Clear"));
    await waitFor(() => expect(within(log).queryByText("Ola joined KXR-428")).toBeNull());
  });

  it("AC8: the sidebar shows no connection status; the host's lobby panel does", async () => {
    const d = hostingDesktop(JAKUB, "online");
    render(<App platform={d.platform} />);
    const nav = await screen.findByRole("navigation", { name: "App" });
    expect(within(nav).queryByRole("status")).toBeNull();
    expect(nav.textContent).not.toMatch(/Connected|Offline|Connecting/);
    await openPlay();
    await pressHost(d.host);
    act(() => d.host.emit(OPEN));
    expect(within(await screen.findByRole("complementary", { name: "Party" })).getByRole("status", { name: "Connected" })).toBeTruthy();
  });

  // Jakub, 17 Dec 21:26: "lobby in local/singleplayer should not show connected status. only in online gameplay through relay."
  it("a local lobby shows no connection status, for the host or a player", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    await openHost(d);
    await pressHost(d.host);
    act(() => d.host.emit(OPEN));
    await screen.findByRole("button", { name: "Close lobby" });
    expect(within(panel()).queryByRole("status")).toBeNull();
    cleanup();
    const p = desktopPlayer();
    render(<App platform={p.platform} />);
    await openPlay();
    act(() => p.player.emit({ ...PLAYER_IDLE, status: "joined", code: "", name: "Ola", me: 2, hostName: "Jakub", people: [] }));
    const side = await screen.findByRole("complementary", { name: "Party" });
    await within(side).findByText("Jakub’s party");
    expect(within(side).queryByRole("status")).toBeNull();
  });

  // Was just "Lobby": "when hosting the game locally hide the title or call it {Name}'s lobby" (Jakub, 19 Dec 21:24).
  it("a local lobby is titled by its host's name, for the host, a desktop player and a browser player", async () => {
    const title = () => document.querySelector(".titlebar-title")!.textContent;
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    await openHost(d);
    await pressHost(d.host);
    act(() => d.host.emit({ ...OPEN, name: "Jakub" }));
    await screen.findByRole("button", { name: "Close lobby" });
    expect(title()).toBe("Jakub’s lobby");
    // It follows the name typed in the lobby.
    act(() => d.host.emit({ name: "Kuba" }));
    await waitFor(() => expect(title()).toBe("Kuba’s lobby"));
    for (const make of [desktopPlayer, browser]) {
      cleanup();
      const p = make();
      render(<App platform={p.platform} />);
      if (make === desktopPlayer) await openPlay();
      await act(async () => {});
      act(() => p.player.emit({ ...PLAYER_IDLE, status: "joined", code: "", name: "Ola", me: 2, hostName: "Jakub", people: [] }));
      await waitFor(() => expect(title()).toBe("Jakub’s lobby"));
    }
  });

  it("AC8: a player's lobby shows the connection", async () => {
    const d = desktopPlayer();
    render(<App platform={d.platform} />);
    const nav = await screen.findByRole("navigation", { name: "App" });
    expect(within(nav).queryByRole("status")).toBeNull();
    await openPlay();
    act(() => d.player.emit({ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 2, hostName: "Jakub", people: [] }));
    expect(await within(await screen.findByRole("complementary", { name: "Party" })).findByRole("status", { name: "Connected" })).toBeTruthy();
  });

  it("Close lobby closes it: at once when it's empty, after the warning when someone is in it", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    await openHost(d);
    await pressHost(d.host);
    act(() => d.host.emit(OPEN));
    fireEvent.click(await screen.findByRole("button", { name: "Close lobby" }));
    await waitFor(() => expect(d.host.leaves).toBe(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await pressHost(d.host);
    act(() => d.host.emit({ ...OPEN, players: [{ peer: 2, name: "Ola", device: "browser", connected: true }] }));
    fireEvent.click(await screen.findByRole("button", { name: "Close lobby" }));
    const ask = await screen.findByRole("alertdialog", { name: "Close the lobby?" });
    expect(ask.textContent).toContain("Ola will be disconnected.");
    fireEvent.click(within(ask).getByRole("button", { name: "Close the lobby" }));
    await waitFor(() => expect(d.host.leaves).toBe(2));
    // Stopping the server with people on it asks first (Jakub, 16 Dec 23:32): server-panel-feedback.test.tsx.
  });

  it("Settings has no Connection group any more (the server address lives on the Host card)", async () => {
    render(<App platform={hostingDesktop().platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(screen.queryByRole("heading", { level: 2, name: "Connection" })).toBeNull();
    expect(screen.queryByLabelText("Relay server")).toBeNull();
  });

  // Found checking in the app: the relay's /j/ code link doesn't fit a local server (DUB-31 links with
  // ?server= instead), and disconnecting yourself would end your own party.
  it("Local network offers no /j/ code link, and your own row in the server tab has no Disconnect", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    d.server.state.people = [{ id: 1, name: "Jakub", role: "host", device: "desktop", address: "127.0.0.1", since: Date.now() }];
    await openHost(d);
    await pressHost(d.host);
    act(() => d.host.emit({ ...OPEN, joinLink: "http://localhost:8080/j/KXR-428" }));
    fireEvent.click(await within(await screen.findByRole("complementary", { name: "Party" })).findByRole("button", { name: "Copy address" }));
    await waitFor(() => expect(d.clipboard.text).toBe("ws://192.168.1.20:7777"));
    fireEvent.click(screen.getByRole("link", { name: "Local server" }));
    const list = await screen.findByRole("table", { name: "Connected" });
    await within(list).findByText("Jakub (host)");
    expect(within(list).queryByRole("button", { name: /Disconnect/ })).toBeNull();
  });

});
