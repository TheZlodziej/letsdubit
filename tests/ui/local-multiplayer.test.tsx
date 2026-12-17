// DUB-31, Jakub (17 Dec 16:13): "the local lobby should not need a code because you cannot make 2 lobbies on the
// same self-hosted server"; "the online website should allow players to join to local server (preferrably through
// url - lobby params in query params)"; Local server "should be located next to the settings (on the bottom on the
// left bar)".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { codeFrom, serverFrom } from "../../client/ui/src/adapters/browser";
import { browser, desktopJoiner, hostingDesktop, JAKUB } from "./fakes/platform";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const OPEN = { status: "open" as const, code: "KXR-428", joinLink: null, players: [] };
const panel = () => screen.getByRole("complementary", { name: "Lobby" });

async function hostLocal(d: ReturnType<typeof hostingDesktop>) {
  await d.server.start(7777);
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
  await screen.findByRole("radiogroup", { name: "Where to host" });
}

describe("Local multiplayer (DUB-31)", () => {
  it("Local server sits at the bottom of the sidebar, next to Settings", async () => {
    const d = hostingDesktop();
    render(<App platform={d.platform} />);
    const nav = await screen.findByRole("navigation", { name: "App" });
    const links = within(nav).getAllByRole("link").map((a) => a.getAttribute("aria-label"));
    expect(links.slice(-2)).toEqual(["Local server", "Settings"]);
    // Below the gap that pushes Settings down, not with the Library items.
    const server = within(nav).getByRole("link", { name: "Local server" });
    expect(server.previousElementSibling?.getAttribute("aria-label")).not.toBe("Join a party");
    expect(server.previousElementSibling?.tagName).toBe("SPAN");
  });

  it("a local lobby is opened, not given a code, and shows the address players join", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await hostLocal(d);
    expect(screen.queryByRole("button", { name: /Generate a code/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open the lobby" }));
    expect(d.host.started).toEqual(["ws://127.0.0.1:7777"]);
    act(() => d.host.emit(OPEN));
    expect(panel().textContent).not.toContain("KXR-428");
    expect(within(panel()).queryByRole("button", { name: /New code/ })).toBeNull();
    // Only the website link to this lobby, copied by clicking it or Copy link (Jakub, 17 Dec 20).
    expect(within(panel()).queryByRole("button", { name: "ws://192.168.1.20:7777, click to copy" })).toBeNull();
    fireEvent.click(within(panel()).getByRole("button", { name: "http://localhost:8080/?server=ws://192.168.1.20:7777, click to copy" }));
    await waitFor(() => expect(d.clipboard.text).toBe("http://localhost:8080/?server=ws://192.168.1.20:7777"));
    d.clipboard.text = "";
    fireEvent.click(within(panel()).getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(d.clipboard.text).toBe("http://localhost:8080/?server=ws://192.168.1.20:7777"));
  });

  // Found in my play check: the relay's code still showed in the title bar and the sidebar.
  it("a local lobby's code shows nowhere: the title says Lobby, the sidebar Party", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await hostLocal(d);
    act(() => d.host.emit(OPEN));
    await waitFor(() => expect(document.title).not.toContain("KXR-428"));
    expect(document.body.textContent).not.toContain("KXR-428");
    expect(within(screen.getByRole("navigation", { name: "App" })).getByText("Party")).toBeTruthy();
  });

  it("the browser link uses the online relay's website when there is no Browser link base", async () => {
    const d = hostingDesktop({ ...JAKUB, webUrl: "" }, "local");
    await hostLocal(d);
    act(() => d.host.emit(OPEN));
    fireEvent.click(await within(panel()).findByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(d.clipboard.text).toBe("https://relay.example.net/?server=ws://192.168.1.20:7777"));
  });

  it("a server that has a party already says so", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await hostLocal(d);
    act(() => d.host.emit({ status: "taken", code: null, joinLink: null, players: [] }));
    expect(within(panel()).getByRole("alert").textContent).toBe("This server already has a party.");
    fireEvent.click(within(panel()).getByRole("button", { name: "Try again" }));
    expect(d.host.started).toEqual(["ws://127.0.0.1:7777"]);
  });

  it("joining on the desktop: Local asks for the server only and joins without a code", async () => {
    const d = desktopJoiner({ saved: "ws://192.168.1.20:7777" });
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Join a party" }));
    const kind = await screen.findByRole("radiogroup", { name: "Where the party is" });
    expect(within(kind).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Local", "Online"]);
    fireEvent.click(within(kind).getByRole("radio", { name: "Local" }));
    expect(screen.queryByLabelText("Lobby code")).toBeNull();
    expect((screen.getByLabelText("Party server") as HTMLInputElement).value).toBe("ws://192.168.1.20:7777");
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    expect(d.player.joins).toEqual([{ code: "", name: "Jakub", server: "ws://192.168.1.20:7777" }]);
    fireEvent.click(within(kind).getByRole("radio", { name: "Online" }));
    expect(screen.getByLabelText("Lobby code")).toBeTruthy();
  });

  // Jakub, 17 Dec 16:55: "code=null|number (null=local lobby) [null is local, if passed the thing will automatically
  // fill in]", "server=string (server address that is default put int)".
  it("the website opened with ?server= and no code: the address filled in, name and microphone, no code", async () => {
    const b = browser();
    render(<App platform={{ ...b.platform, localServer: "ws://192.168.1.20:7777" }} />);
    await screen.findByRole("button", { name: "Join party" });
    expect(screen.queryByLabelText("Lobby code")).toBeNull();
    const field = screen.getByLabelText("Party server") as HTMLInputElement;
    expect(field.value).toBe("ws://192.168.1.20:7777");
    fireEvent.change(field, { target: { value: "ws://192.168.1.21:7777" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ola" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    expect(b.player.joins).toEqual([{ code: "", name: "Ola", server: "ws://192.168.1.21:7777" }]);
  });

  it("the website opened with ?server= and ?code=: both filled in", async () => {
    const b = browser("KXR428");
    render(<App platform={{ ...b.platform, localServer: "wss://dub.example.net/relay" }} />);
    await screen.findByRole("button", { name: "Join party" });
    expect((screen.getByLabelText("Lobby code") as HTMLInputElement).value).toBe("KXR428");
    expect((screen.getByLabelText("Party server") as HTMLInputElement).value).toBe("wss://dub.example.net/relay");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ola" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    expect(b.player.joins).toEqual([{ code: "KXR-428", name: "Ola", server: "wss://dub.example.net/relay" }]);
  });

  // Jakub, 17 Dec 16:55: "do self-signed https" (for the web app the local server can host); 17:14: "the web app
  // label and toggle is too big - match it with the server address, you can do select button with (enable/disable).
  // By default use enable"; 17:46: "the web server was supposed to be a toggle switch".
  // Changed by Jakub, 17 Dec 20:23: "Remove ws:// from the server address (hide it). we will use the same input for both. Host the webapp by default. add Copy websocket address and copy website address next to each other."
  it("Local server always hosts the web app too; there is no switch for it", async () => {
    const d = hostingDesktop(JAKUB, "local");
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    await screen.findByRole("heading", { level: 1, name: "Local server" });
    expect(screen.queryByRole("radiogroup", { name: "Web app" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(d.server.webs).toEqual([true]));
    fireEvent.click(await screen.findByRole("button", { name: "Copy website address" }));
    await waitFor(() => expect(d.clipboard.text).toBe("https://192.168.1.20:6767"));
  });

  it("with the web app on, the lobby's browser link opens it on this server", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777, true);
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    await screen.findByRole("radiogroup", { name: "Where to host" });
    act(() => d.host.emit(OPEN));
    fireEvent.click(within(panel()).getByRole("button", { name: "Copy link" }));
    // ?server=local: the page finds the server where it came from (Jakub, 17 Dec 20:47).
    await waitFor(() => expect(d.clipboard.text).toBe("https://192.168.1.20:7777/?server=local"));
  });

  // Jakub, 17 Dec 17:13: "The address the host gave you." should not be there.

  it("Party server has no line of help under it", async () => {
    const d = desktopJoiner({ saved: "ws://192.168.1.20:7777" });
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Join a party" }));
    await screen.findByLabelText("Party server");
    expect(screen.queryByText("The address the host gave you.")).toBeNull();
  });

  // Was "show both web app and websocket url" (17 Dec 17:13); changed by Jakub, 17 Dec 20:27: "In local mode, when creating a lobby, do not show address of server and websocket. Make it just the wbsite pointed to this lobby url and copy button under it (when you click on the text it should also copy it)".
  it("a local lobby shows only its website link, with Copy link under it", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777, true);
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    await screen.findByRole("radiogroup", { name: "Where to host" });
    act(() => d.host.emit(OPEN));
    const link = "https://192.168.1.20:7777/?server=local";
    const text = within(panel()).getByRole("button", { name: `${link}, click to copy` });
    expect(panel().textContent).not.toContain("ws://192.168.1.20:7777C");
    expect(within(panel()).queryByRole("button", { name: "https://192.168.1.20:7777, click to copy" })).toBeNull();
    expect(within(panel()).queryByRole("button", { name: "Copy address" })).toBeNull();
    const copy = within(panel()).getByRole("button", { name: "Copy link" });
    expect(text.compareDocumentPosition(copy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(text);
    await waitFor(() => expect(d.clipboard.text).toBe(link));
  });

  // Jakub, 17 Dec 17:13: "When someone joins and starts the game nothing happens for the browser guy".
  it("a browser player's Record opens when the host starts, with their lines from the clips", async () => {
    const b = browser();
    b.player.clipFiles = [{ line: { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Go" }, leadMs: 2000, url: "blob:clip-2" }];
    render(<App platform={{ ...b.platform, localServer: "ws://192.168.1.20:7777" }} />);
    await screen.findByRole("button", { name: "Join party" });
    act(() => b.player.emit({ status: "joined", code: "", name: "Ola", me: 1, hostName: "Jakub", people: [], recording: false }));
    await screen.findByRole("complementary", { name: "Lobby" });
    act(() => b.player.emit({ recording: true }));
    expect((await screen.findAllByText("Go")).length).toBeGreaterThan(0);
    await waitFor(() => expect(document.querySelector("video")?.getAttribute("src")).toBe("blob:clip-2"));
  });

  it("the link's query names the server, and ?code= the lobby (code=null: none)", () => {
    expect(serverFrom("?server=ws://192.168.1.20:7777")).toBe("ws://192.168.1.20:7777");
    expect(serverFrom("?server=ws%3A%2F%2F%5Bfd00%3A%3A20%5D%3A7777")).toBe("ws://[fd00::20]:7777");
    expect(serverFrom("?server=http://evil")).toBeUndefined();
    expect(serverFrom("")).toBeUndefined();
    // Jakub, 17 Dec 20:47: "actually can the query parameter be local and you'd just use the local address + ws://..." The page's own address, over wss:// on https (a browser blocks ws:// there).
    expect(serverFrom("?server=local", { protocol: "https:", host: "192.168.1.20:7777" })).toBe("wss://192.168.1.20:7777");
    expect(serverFrom("?server=local", { protocol: "http:", host: "localhost:1420" })).toBe("ws://localhost:1420");
    expect(codeFrom("?code=kxr-428")).toBe("kxr-428");
    expect(codeFrom("?code=null")).toBeUndefined();
    expect(codeFrom("?x=1")).toBeUndefined();
  });
});

// Jakub, 17 Dec 19:51: "can you add this kind of tag in the tabs list on the left when the local server is on. If its
// collapsed, just yellow dot in the corner of an icon."
// Changed by Jakub, 17 Dec 19:56: "the dot in collapsed list should be green. in expanded I think you should do the same
// (dot in corner of icon) because the running string doesnt fit there".
describe("Local server in the sidebar shows when it's on (DUB-31)", () => {
  it("a dot on the icon while it runs, open or collapsed; no Running tag", async () => {
    const d = hostingDesktop(JAKUB, "local");
    render(<App platform={d.platform} />);
    const item = () => screen.getByRole("link", { name: "Local server" });
    await waitFor(() => expect(item()).toBeTruthy());
    expect(item().querySelector(".sb-tag")).toBeNull();
    fireEvent.click(item());
    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    await waitFor(() => expect(item().querySelector(".sb-icon .sb-icon-dot")).toBeTruthy());
    expect(item().querySelector(".sb-tag")).toBeNull();
    expect(item().textContent).toBe("Local server");
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(item().querySelector(".sb-icon .sb-icon-dot")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(item().querySelector(".sb-icon-dot")).toBeNull());
  });

  it("the dot is green, in the icon's corner", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.sb-icon-dot\{[^}]*position:absolute[^}]*background:var\(--ok\)[^}]*\}/);
    expect(css).not.toContain(".sb-tag");
  });
});

// Jakub, 17 Dec 19:51: "this is how connected users should look like" (a device icon, the name over "Desktop
// 127.0.0.1", how long, a green dot).
describe("Local server: Connected list (DUB-31)", () => {
  it("each person has their device's icon, name over device and address, time, and a green dot", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(6767);
    d.server.state = { ...d.server.state, people: [
      { id: 1, name: "Jakub", role: "host", device: "desktop", address: "127.0.0.1", since: Date.now() - 8000 },
      { id: 2, name: "Ola", role: "player", device: "browser", address: "192.168.1.30", since: Date.now() - 3000 },
    ] };
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    const table = await screen.findByRole("table", { name: "Connected" });
    const host = await within(table).findByRole("row", { name: /Jakub/ });
    expect(host.querySelector('[data-icon="desktop"]')).toBeTruthy();
    expect(within(host).getByText("Jakub (host)")).toBeTruthy();
    expect(host.querySelector(".person-dot[title=Connected]")).toBeTruthy();
    const ola = within(table).getByRole("row", { name: /Ola/ });
    expect(ola.querySelector('[data-icon="browser"]')).toBeTruthy();
    expect(within(ola).getByRole("button", { name: "More for Ola" })).toBeTruthy();
  });

  // Jakub, 17 Dec 20:24: "Use grey icons for connected users (to show their devices. Show only their ip. Use similar style in lobby".
  it("the device icon is grey, with only the address under the name", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(6767);
    d.server.state = { ...d.server.state, people: [
      { id: 2, name: "Ola", role: "player", device: "browser", address: "192.168.1.30", since: Date.now() - 3000 },
    ] };
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    const table = await screen.findByRole("table", { name: "Connected" });
    const ola = await within(table).findByRole("row", { name: /Ola/ });
    expect(ola.querySelector(".srv-who")?.textContent).toBe("Ola192.168.1.30");
    expect(within(ola).getByRole("img", { name: "Browser" })).toBeTruthy();
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.srv-device\{[^}]*color:var\(--muted\)/);
  });

  it("the lobby's People rows look the same: a grey device icon by the name, no Device column", async () => {
    const d = hostingDesktop(JAKUB, "local");
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    const side = await screen.findByRole("complementary", { name: "Lobby" });
    expect(within(side).queryByText("Device")).toBeNull();
    const me = within(side).getByText(/\(you/).closest(".person") as HTMLElement;
    expect(me.querySelector(".srv-device [data-icon=desktop]")).toBeTruthy();
  });
});

// Jakub, 17 Dec 19:53 (mock): "the right side of the server should look similar to this. except make the uri a
// non-editable input (or editable but both ports will change at the same time when you edit one of them."
describe("Local server: the Server panel (DUB-31)", () => {
  const open = async (d: ReturnType<typeof hostingDesktop>) => {
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    return screen.findByRole("complementary", { name: "Server" });
  };

  // Jakub, 17 Dec 20:05: "this was supposed to be just inspiration of how to present the data. We need to stay
  // consistant with the design." The panel keeps the app's layout: no cards, no header pill.
  it("keeps the app's layout: the status, fields with labels and the full-width Start, no cards", async () => {
    const d = hostingDesktop(JAKUB, "local");
    const side = await open(d);
    expect(side.querySelector(".srv-card, .srv-cards, .srv-head, .srv-pill")).toBeNull();
    expect(side.querySelector(".srv-top .srv-state")).toBeTruthy();
    expect(within(side).getByRole("button", { name: "Start" }).classList.contains("srv-go")).toBe(true);
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).not.toMatch(/\.srv-card|\.srv-pill|\.srv-head/);
  });

  // Changed by Jakub, 17 Dec 20:23: "Remove ws:// from the server address (hide it). we will use the same input for both. Host the webapp by default. add Copy websocket address and copy website address next to each other."
  it("one address field without ws://; Copy websocket address and Copy website address side by side", async () => {
    const d = hostingDesktop(JAKUB, "local");
    const side = await open(d);
    expect(within(side).queryByLabelText("Web app address")).toBeNull();
    expect(side.querySelector(".fld-pre")?.textContent).toBe("192.168.1.20:");
    fireEvent.change(within(side).getByLabelText("Port"), { target: { value: "7000" } });
    fireEvent.click(within(side).getByRole("button", { name: "Start" }));
    const ws = await within(side).findByRole("button", { name: "Copy websocket address" });
    const web = within(side).getByRole("button", { name: "Copy website address" });
    expect(ws.parentElement).toBe(web.parentElement);
    expect(ws.parentElement!.className).toBe("srv-copies");
    await waitFor(() => expect(ws.hasAttribute("disabled")).toBe(false));
    fireEvent.click(ws);
    await waitFor(() => expect(d.clipboard.text).toBe("ws://192.168.1.20:7000"));
    fireEvent.click(web);
    await waitFor(() => expect(d.clipboard.text).toBe("https://192.168.1.20:7000"));
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.srv-copies\{[^}]*display:flex/);
  });

  it("Connected has a count, and each player's row a ⋮ menu with Disconnect", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(6767);
    d.server.state = { ...d.server.state, people: [
      { id: 1, name: "Jakub", role: "host", device: "desktop", address: "127.0.0.1", since: Date.now() - 8000 },
      { id: 2, name: "Ola", role: "player", device: "browser", address: "192.168.1.30", since: Date.now() - 3000 },
    ] };
    const side = await open(d);
    await within(side).findByRole("table", { name: "Connected" });
    expect(side.querySelector(".phd .count")?.textContent).toBe("2");
    const table = within(side).getByRole("table", { name: "Connected" });
    expect(within(within(table).getByRole("row", { name: /Jakub/ })).queryByRole("button", { name: /More/ })).toBeNull();
    fireEvent.click(within(table).getByRole("button", { name: "More for Ola" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Disconnect" }));
    await waitFor(() => expect(d.server.disconnected).toEqual([2]));
  });

});

// Jakub, 17 Dec 19:53: "The number in the corner with the background should be applied to every table or window that
// has count in the corner."
describe("Counts in a corner (DUB-31)", () => {
  const src = (f: string) => readFileSync(resolve(__dirname, "../../client/ui/src/features", f), "utf8");
  it("every header count is the same badge", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.count\{[^}]*background:var\(--raised\)[^}]*border-radius:4px/);
    for (const [file, what] of [
      ["lobby/LobbyScreen.tsx", "people.length"],
      ["player/PlayerLobby.tsx", "people.length"],
      ["projects/EditorScreen.tsx", "script.characters.length"],
      ["projects/EditorScreen.tsx", "lines.length}</span></div>"],
      ["local-server/LocalServerScreen.tsx", "people.length"],
    ]) {
      const line = src(file).split("\n").find((l) => l.includes(what) && l.includes("phd") || (l.includes(what) && l.includes("srv-card-h")));
      expect(line, `${file} ${what}`).toMatch(/className="count[ "]/);
    }
  });
});

// Jakub, 17 Dec 19:58: "server logs table should have auto scroll button and search bar on the bottom (first search bar,
// then auto scroll toggle)".
describe("Server log: search and auto-scroll (DUB-31)", () => {
  const open = async () => {
    const d = hostingDesktop(JAKUB, "local");
    d.server.lines = [{ at: Date.now(), text: "Server started on port 6767" }, { at: Date.now(), text: "Ola joined KXR-428" }];
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    const log = await screen.findByRole("log", { name: "Server log" });
    await within(log).findByText("Ola joined KXR-428");
    return { d, log };
  };

  it("a bar under the log: search first, then the auto-scroll toggle", async () => {
    const { log } = await open();
    const bar = log.nextElementSibling as HTMLElement;
    expect(bar.className).toBe("srv-log-bar");
    const search = within(bar).getByRole("searchbox", { name: "Search the log" });
    const toggle = within(bar).getByRole("switch", { name: "Auto-scroll" });
    expect(search.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("search shows only the lines that match", async () => {
    const { log } = await open();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the log" }), { target: { value: "ola" } });
    expect(within(log).queryByText("Server started on port 6767")).toBeNull();
    expect(within(log).getByText("Ola joined KXR-428")).toBeTruthy();
  });

  it("with auto-scroll on, new lines scroll to the end; off, the log stays put", async () => {
    const { d, log } = await open();
    Object.defineProperty(log, "scrollHeight", { configurable: true, value: 900 });
    d.server.lines = [...d.server.lines, { at: Date.now(), text: "Tom joined KXR-428" }];
    await within(log).findByText("Tom joined KXR-428", {}, { timeout: 3000 });
    expect(log.scrollTop).toBe(900);
    const toggle = screen.getByRole("switch", { name: "Auto-scroll" });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    log.scrollTop = 100;
    d.server.lines = [...d.server.lines, { at: Date.now(), text: "Ann joined KXR-428" }];
    await within(log).findByText("Ann joined KXR-428", {}, { timeout: 3000 });
    expect(log.scrollTop).toBe(100);
    fireEvent.click(toggle);
    expect(log.scrollTop).toBe(900);
  });

  // Jakub, 17 Dec 20:23: "auto scroll justified to the right".
  it("the bar sits under the log with the panel's line above it; Auto-scroll on the right", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.srv-auto\{[^}]*margin-left:auto/);
    expect(css).toMatch(/\.srv-log-bar\{[^}]*display:flex[^}]*border-top:1px solid var\(--line\)/);
  });
});

// Jakub, 17 Dec 21:00: "connection status can be also next to the icon (in corner) so they line up".
describe("The connection dot sits on the device icon (DUB-31)", () => {
  it("in the Connected list, the dot is in the icon's corner and the last cell holds only the ⋮", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(6767);
    d.server.state = { ...d.server.state, people: [
      { id: 2, name: "Ola", role: "player", device: "browser", address: "192.168.1.30", since: Date.now() - 3000 },
    ] };
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    const table = await screen.findByRole("table", { name: "Connected" });
    const ola = await within(table).findByRole("row", { name: /Ola/ });
    expect(ola.querySelector(".srv-device > .person-dot[title=Connected]")).toBeTruthy();
    expect(ola.querySelector(".srv-end .person-dot")).toBeNull();
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.srv-device>\.person-dot\{[^}]*position:absolute/);
    expect(css).toMatch(/\.srv-device\{[^}]*position:relative/);
  });

  it("in the lobby too", async () => {
    const d = hostingDesktop(JAKUB, "local");
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    const side = await screen.findByRole("complementary", { name: "Lobby" });
    const me = within(side).getByText(/\(you/).closest(".person") as HTMLElement;
    expect(me.querySelector(".srv-device > .person-dot")).toBeTruthy();
    expect([...me.children].some((c) => c.classList.contains("person-dot"))).toBe(false);
  });
});
