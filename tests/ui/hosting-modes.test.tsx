// DUB-22: where to host (Jakub, 16 Dec): "No need for any server - you are playing on your
// own [default option]", "local server that you can start in (new) tab ... start the local
// server on selected port, see users connected and disconnect them", "relay server ... enter
// a url, but you can revert it to the default one", "Connection status should not appear on
// the bar anymore", "debug logs on self-hosted one ... a button that shows logs".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktopPlayer, hostingDesktop, JAKUB } from "./fakes/platform";

const OPEN = { status: "open" as const, code: "KXR-428", joinLink: null, players: [] };
const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const where = () => screen.getByRole("radiogroup", { name: "Where to host" });
const mode = (name: string) => within(where()).getByRole("radio", { name });
const panel = () => screen.getByRole("complementary", { name: "Lobby" });

async function openHost(d: ReturnType<typeof hostingDesktop>) {
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
  await screen.findByRole("radiogroup", { name: "Where to host" });
}

async function openServerTab() {
  fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
  return screen.findByRole("heading", { level: 1, name: "Local server" });
}

describe("Where to host (DUB-22)", () => {
  it("AC1: Alone is picked the first time: no code, Start recording; the choice is remembered", async () => {
    const d = hostingDesktop();
    await openHost(d);
    expect(mode("Singleplayer").getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("button", { name: /Generate a code/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Start recording" })).toBeTruthy();
    fireEvent.click(mode("Online"));
    expect(d.hosting.saved).toEqual(["online"]);
  });

  it("the modes are Singleplayer, Local and Online, with no note under Singleplayer (Jakub, 17 Dec 01:20)", async () => {
    await openHost(hostingDesktop());
    expect(within(where()).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Singleplayer", "Local", "Online"]);
    expect(screen.queryByText(/No server: you dub every line yourself/)).toBeNull();
  });

  it("AC1: opens on the remembered choice", async () => {
    await openHost(hostingDesktop(JAKUB, "online"));
    expect(mode("Online").getAttribute("aria-checked")).toBe("true");
  });

  it("AC2: Online shows the relay address; Use default puts back the deployment's; Generate a code uses it", async () => {
    const d = hostingDesktop(JAKUB, "online");
    await openHost(d);
    const field = screen.getByLabelText("Relay server") as HTMLInputElement;
    expect(field.value).toBe(JAKUB.relayUrl);
    fireEvent.click(btn("Use default"));
    await waitFor(() => expect(field.value).toBe("wss://relay.example.net/relay"));
    await waitFor(() => expect(d.profile.saved.at(-1)?.relayUrl).toBe("wss://relay.example.net/relay"));
    fireEvent.click(screen.getByRole("button", { name: /Generate a code/ }));
    expect(d.host.started).toEqual(["wss://relay.example.net/relay"]);
  });

  it("AC2: without a relay address and without a default, Generate a code is off", async () => {
    const d = hostingDesktop({ ...JAKUB, relayUrl: "" }, "online");
    d.platform.defaultRelay = async () => "";
    await openHost(d);
    expect((screen.getByLabelText("Relay server") as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("button", { name: /Generate a code/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("AC2: a wrong address says why and keeps Generate a code off", async () => {
    await openHost(hostingDesktop(JAKUB, "online"));
    fireEvent.change(screen.getByLabelText("Relay server"), { target: { value: "ws://2001:db8::7:7777" } });
    expect(screen.getByText("Put an IPv6 address in square brackets, like ws://[2001:db8::7]:7777")).toBeTruthy();
    expect((screen.getByRole("button", { name: /Generate a code/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("AC3: Local network with the server off opens the Local server tab", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await openHost(d);
    expect(screen.queryByRole("button", { name: /Generate a code/ })).toBeNull();
    fireEvent.click(btn("Open Local server"));
    await screen.findByRole("heading", { level: 1, name: "Local server" });
  });

  it("AC4: the Local server tab starts on a port and lists the addresses to share; a taken port says so", async () => {
    const d = hostingDesktop();
    render(<App platform={d.platform} />);
    await openServerTab();
    const port = screen.getByLabelText("Port") as HTMLInputElement;
    // 6767 by default (Jakub, 16 Dec 23:56).
    expect(port.value).toBe("6767");
    d.server.failStart = "Port 6767 is in use, pick another";
    fireEvent.click(btn("Start"));
    expect(await screen.findByText("Port 6767 is in use, pick another")).toBeTruthy();
    fireEvent.change(port, { target: { value: "7788" } });
    fireEvent.click(btn("Start"));
    expect(await within(screen.getByRole("main")).findByText("Running")).toBeTruthy();
    expect(d.server.started).toEqual([6767, 7788]);
    // One address: the port field's mask, copied with the button next to it (Jakub, 16 Dec 23:56).
    fireEvent.click(btn("Copy websocket address"));
    await waitFor(() => expect(d.clipboard.text).toBe("ws://192.168.1.20:7788"));
    fireEvent.click(btn("Stop"));
    expect(await screen.findByText("Stopped")).toBeTruthy();
  });

  it("AC4: refuses a port that isn't 1024 to 65535", async () => {
    render(<App platform={hostingDesktop().platform} />);
    await openServerTab();
    fireEvent.change(screen.getByLabelText("Port"), { target: { value: "80" } });
    expect(screen.getByText("Use a port from 1024 to 65535")).toBeTruthy();
    expect(btn("Start").disabled).toBe(true);
  });

  // DUB-31: a local lobby has no code; it is opened, and shows the address players join (local-multiplayer.test.tsx).
  it("AC5: with the local server running, Open the lobby makes the lobby on it", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    await openHost(d);
    fireEvent.click(await screen.findByRole("button", { name: "Open the lobby" }));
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
    fireEvent.click(within(nav).getByRole("link", { name: "Host a party" }));
    await screen.findByRole("radiogroup", { name: "Where to host" });
    act(() => d.host.emit(OPEN));
    expect(within(panel()).getByRole("status", { name: "Connected" })).toBeTruthy();
  });

  // Jakub, 17 Dec 21:26: "lobby in local/singleplayer should not show connected status. only in online gameplay through relay."
  it("a local lobby shows no connection status, for the host or a player", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    await openHost(d);
    act(() => d.host.emit(OPEN));
    await screen.findByRole("button", { name: "Close lobby" });
    expect(within(panel()).queryByRole("status")).toBeNull();
    cleanup();
    const p = desktopPlayer();
    render(<App platform={p.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Join a party" }));
    await screen.findByLabelText("Lobby code");
    act(() => p.player.emit({ status: "joined", code: "", name: "Ola", me: 2, hostName: "Jakub", people: [] }));
    const side = await screen.findByRole("complementary", { name: "Lobby" });
    await within(side).findByText("You play");
    expect(within(side).queryByRole("status")).toBeNull();
  });

  it("AC8: a player's lobby shows the connection", async () => {
    const d = desktopPlayer();
    render(<App platform={d.platform} />);
    const nav = await screen.findByRole("navigation", { name: "App" });
    expect(within(nav).queryByRole("status")).toBeNull();
    fireEvent.click(within(nav).getByRole("link", { name: "Join a party" }));
    await screen.findByLabelText("Lobby code");
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 2, hostName: "Jakub", people: [] }));
    expect(await within(await screen.findByRole("complementary", { name: "Lobby" })).findByRole("status", { name: "Connected" })).toBeTruthy();
  });

  // Changed by Jakub, 17 Dec 21:27: "cannot close lobby once hosted (cannot switch to singleplayer or online...) - if anyone is playing this should also trigger a warning that everyone will be disconnected".
  it("AC9: with someone in the party, changing the mode warns that everyone will be disconnected", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    await openHost(d);
    act(() => d.host.emit({ ...OPEN, players: [{ peer: 2, name: "Ola", device: "browser", connected: true, micReady: true }] }));
    expect((mode("Singleplayer") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(mode("Singleplayer"));
    const ask = await screen.findByRole("alertdialog", { name: "Close the lobby?" });
    expect(ask.textContent).toContain("Ola will be disconnected.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(d.host.leaves).toBe(0);
    expect(mode("Local").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(mode("Singleplayer"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Close the lobby" }));
    await waitFor(() => expect(d.host.leaves).toBe(1));
    expect(mode("Singleplayer").getAttribute("aria-checked")).toBe("true");
  });

  it("Close lobby closes it: at once when it's empty, after the warning when someone is in it", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    await openHost(d);
    act(() => d.host.emit(OPEN));
    fireEvent.click(await screen.findByRole("button", { name: "Close lobby" }));
    await waitFor(() => expect(d.host.leaves).toBe(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    act(() => d.host.emit({ ...OPEN, players: [{ peer: 2, name: "Ola", device: "browser", connected: true, micReady: true }] }));
    fireEvent.click(await screen.findByRole("button", { name: "Close lobby" }));
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Close the lobby?" })).getByRole("button", { name: "Close the lobby" }));
    await waitFor(() => expect(d.host.leaves).toBe(2));
    // Stopping the server with people on it asks first (Jakub, 16 Dec 23:32): server-panel-feedback.test.tsx.
  });

  it("Settings has no Connection group any more (the relay address lives in Host a party)", async () => {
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
    act(() => d.host.emit({ ...OPEN, joinLink: "http://localhost:8080/j/KXR-428" }));
    fireEvent.click(within(panel()).getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(d.clipboard.text).not.toContain("/j/"));
    fireEvent.click(screen.getByRole("link", { name: "Local server" }));
    const list = await screen.findByRole("table", { name: "Connected" });
    await within(list).findByText("Jakub (host)");
    expect(within(list).queryByRole("button", { name: /Disconnect/ })).toBeNull();
  });
});
