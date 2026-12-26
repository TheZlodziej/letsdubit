// DUB-36: one Play screen. Three cards (Host a party, Join a party, Singleplayer) and one lobby layout.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browser, JAKUB, PLAYER_IDLE, playDesktop } from "./fakes/platform";
import { OPEN, card, hostParty, openPlay, startSolo, pressHost, running } from "./fakes/play";
import { choose } from "./fakes/select";

const SCRIPT = {
  characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#F57BBE" }],
  lines: [
    { id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" },
    { id: "2", character: "b", startMs: 2000, endMs: 3000, text: "No" },
  ],
};

function withProject(d: ReturnType<typeof playDesktop>) {
  d.projects.rows = [{ id: "a", name: "Night bus - pilot scene", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.a = SCRIPT;
  return d;
}

/** Play's status bar. */
const status = () => within(within(screen.getByRole("main", { name: "Play" })).getByRole("status"));

const messages = () => [...document.querySelectorAll(".footer-status .message")].map((m) => m.textContent);

const OLA = { peer: 1, name: "Ola", device: "browser" as const, connected: true };

describe("AC1: Play is the sidebar's first item, with no Library heading", () => {
  it("lists Play, Projects and Library, then Local server (while it runs, DUB-50) and Settings", async () => {
    render(<App platform={(await running(playDesktop())).platform} />);
    const nav = await screen.findByRole("navigation", { name: "App" });
    await within(nav).findByRole("link", { name: "Local server" });
    const items = [...nav.querySelectorAll("a.sbi")].map((a) => a.getAttribute("aria-label"));
    expect(items).toEqual(["Play", "Projects", "Library", "Local server", "Settings"]);
    // No Library section heading; since DUB-51 "Library" is only the old Dubbed videos item's name.
    expect(within(nav).queryAllByText("Library").every((el) => el.closest("a.sbi"))).toBe(true);
    expect(within(nav).queryByText("Host a party")).toBeNull();
    expect(within(nav).queryByText("Join a party")).toBeNull();
  });
});

describe("AC2: three cards", () => {
  it("Host a party, Join a party and Singleplayer, each with its line and one primary button", async () => {
    render(<App platform={playDesktop().platform} />);
    await openPlay();
    expect(card("Host a party").getByText("Get a code for your friends.")).toBeTruthy();
    expect(card("Join a party").getByText("Enter the code from the host.")).toBeTruthy();
    expect(card("Singleplayer").getByText("Voice every character yourself.")).toBeTruthy();
    for (const [c, b] of [["Host a party", "Host party"], ["Join a party", "Join party"], ["Singleplayer", "Start singleplayer"]] as const) {
      expect(card(c).getByRole("button", { name: b }).className).toContain("pri");
    }
    // One person for Singleplayer; no project on any card (Jakub, 19 Dec 15:21).
    expect(screen.getByRole("region", { name: "Singleplayer" }).querySelector('[data-icon="person"]')).toBeTruthy();
    expect(screen.queryByLabelText("Project")).toBeNull();
  });

  it("the cards start at the top, all one size, in a grid that lines their buttons up (stylesheet)", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.play-cards\{[^}]*display:grid/);
    // "only centered horizontally and normal alignment to top", "the same size no matter which row" (Jakub, 19 Dec 19:48).
    expect(css).toMatch(/\.play-cards\{[^}]*grid-auto-rows:minmax\(500px,1fr\)/);
    expect(css).toMatch(/\.play-card-go\{[^}]*margin-top:auto/);
  });
});

describe("AC3 and AC4: Host a party", () => {
  it("Online: Server and Browser link base, each with Use default; Host party hosts on the server", async () => {
    const d = playDesktop({ profile: { ...JAKUB, relayUrl: "" } });
    render(<App platform={d.platform} />);
    await openPlay();
    const host = card("Host a party");
    const server = await waitFor(() => { const f = host.getByLabelText("Server") as HTMLInputElement; expect(f.value).toBe("wss://relay.example.net/relay"); return f; });
    expect(host.getByLabelText("Browser link base")).toBeTruthy();
    expect(host.getAllByRole("button", { name: "Use default" })).toHaveLength(2);
    fireEvent.change(server, { target: { value: "wss://mine.example.net/relay" } });
    fireEvent.click(host.getAllByRole("button", { name: "Use default" })[0]);
    expect(server.value).toBe("wss://relay.example.net/relay");
    fireEvent.click(host.getByRole("button", { name: "Host party" }));
    // The address is saved first, then hosting starts on it (DUB-37).
    await waitFor(() => expect(d.host.started).toEqual(["wss://relay.example.net/relay"]));
  });

  // Was Open Local server in its place (Jakub, 20 Dec 05:10): local-party-server.test.tsx.
  it("Local with the server off: Host party is there all the same", async () => {
    render(<App platform={playDesktop({ choice: "local" }).platform} />);
    await openPlay();
    const host = card("Host a party");
    expect(host.getByText("Share your server address with your friends.")).toBeTruthy();
    expect(host.getByRole("button", { name: "Host party" }).className).toContain("pri");
    expect(host.queryByRole("button", { name: "Open Local server" })).toBeNull();
  });

  it("Local with the server on: Host party hosts on it, and the address isn't on Play (Jakub, 19 Dec 19:58)", async () => {
    const d = playDesktop({ choice: "local" });
    await d.server.start(6767);
    render(<App platform={d.platform} />);
    await openPlay();
    await pressHost(d.host);
    expect(d.host.started).toEqual(["ws://127.0.0.1:6767"]);
  });

  it("\"Local server is on at\" is nowhere on Play", async () => {
    const d = playDesktop({ choice: "local" });
    await d.server.start(6767);
    render(<App platform={d.platform} />);
    await openPlay();
    await card("Host a party").findByRole("button", { name: "Host party" });
    expect(screen.queryByText(/Local server is on/)).toBeNull();
    expect(screen.queryByText("ws://192.168.1.20:6767")).toBeNull();
  });

  it("the switch is remembered", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    fireEvent.click(card("Host a party").getByRole("radio", { name: "Local" }));
    expect(d.hosting.saved).toEqual(["local"]);
  });

  it("a server that can't be reached says so in the status bar", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    fireEvent.click(card("Host a party").getByRole("button", { name: "Host party" }));
    act(() => d.host.emit({ status: "unreachable" }));
    expect(await status().findByText("Failed to reach this server. Check its address.")).toBeTruthy();
    expect(card("Host a party").queryByText(/reach this server/)).toBeNull();
  });
});

describe("AC5 and AC7: Join a party", () => {
  it("Online: Server, Lobby code with Paste, then Name filled with your name; Join party joins", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    const join = card("Join a party");
    const fields = [...screen.getByRole("form", { name: "Join a party" }).querySelectorAll("input")].map((i) => i.id);
    expect(fields).toEqual(["join-relay", "join-code", "join-name"]);
    expect((join.getByLabelText("Name") as HTMLInputElement).value).toBe("Jakub");
    expect(join.getByRole("button", { name: "Paste code" })).toBeTruthy();
    fireEvent.change(join.getByLabelText("Lobby code"), { target: { value: "kxr428" } });
    fireEvent.click(join.getByRole("button", { name: "Join party" }));
    expect(d.player.joins).toEqual([{ code: "KXR-428", name: "Jakub", server: JAKUB.relayUrl }]);
  });

  it("Local: Server address with Paste and Name, no code", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    const join = card("Join a party");
    fireEvent.click(join.getByRole("radio", { name: "Local" }));
    expect(join.getByText("Enter the host's server address.")).toBeTruthy();
    expect(join.queryByLabelText("Lobby code")).toBeNull();
    fireEvent.change(join.getByLabelText("Server address"), { target: { value: "ws://192.168.0.12:6767" } });
    fireEvent.click(join.getByRole("button", { name: "Join party" }));
    expect(d.player.joins).toEqual([{ code: "", name: "Jakub", server: "ws://192.168.0.12:6767" }]);
    expect(d.joinServer.saved).toEqual(["ws://192.168.0.12:6767"]);
  });

  // The lobby shows the web app's address (Jakub, 19 Dec 21:47), so the app joins by it too, or by the browser link.
  it.each(["https://192.168.0.12:6767", "https://192.168.0.12:6767/", "https://192.168.0.12:6767/j/local"])("Local: joins by the web app's address %s", async (typed) => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    const join = card("Join a party");
    fireEvent.click(join.getByRole("radio", { name: "Local" }));
    fireEvent.change(join.getByLabelText("Server address"), { target: { value: typed } });
    fireEvent.click(join.getByRole("button", { name: "Join party" }));
    expect(d.player.joins).toEqual([{ code: "", name: "Jakub", server: "ws://192.168.0.12:6767" }]);
    // Its errors still find their field.
    act(() => d.player.emit({ status: "unreachable" }));
    expect(await screen.findByText("Failed to reach this server. Check its address.")).toBeTruthy();
  });

  // "when you click online/local i dont want the height of the elements to change" (Jakub, 19 Dec 21:08).
  // The cards share one size (the grid's rows), so Local, with one field less, doesn't change it.
  it("the card is as tall in Local as in Online: the button stays at the card's end", async () => {
    render(<App platform={playDesktop().platform} />);
    await openPlay();
    const form = screen.getByRole("form", { name: "Join a party" });
    fireEvent.click(card("Join a party").getByRole("radio", { name: "Local" }));
    expect(form.classList.contains("play-card")).toBe(true);
    expect(form.lastElementChild!.classList.contains("play-card-go")).toBe(true);
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.play-card\{[^}]*flex-direction:column/);
    expect(css).toMatch(/\.play-card-go\{[^}]*margin-top:auto/);
  });

  it("a remembered local server opens on Local", async () => {
    const d = playDesktop({ saved: "ws://192.168.0.12:6767" });
    render(<App platform={d.platform} />);
    await openPlay();
    expect((card("Join a party").getByLabelText("Server address") as HTMLInputElement).value).toBe("192.168.0.12:6767");
  });

  it("a taken name shows in the status bar in the canvas's words", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    const join = card("Join a party");
    fireEvent.change(join.getByLabelText("Lobby code"), { target: { value: "KXR-428" } });
    fireEvent.change(join.getByLabelText("Name"), { target: { value: "Kuba" } });
    fireEvent.click(join.getByRole("button", { name: "Join party" }));
    act(() => d.player.emit({ status: "refused", error: "name_taken" }));
    expect(await status().findByText("Kuba is taken. Pick another name.")).toBeTruthy();
    expect(join.getByLabelText("Name").getAttribute("aria-invalid")).toBe("true");
    act(() => d.player.emit({ status: "refused", error: "no_such_lobby" }));
    expect(await status().findByText("There is no party with this code on this server.")).toBeTruthy();
    expect(join.queryByText(/no party with/i)).toBeNull();
  });

  it("\"Join a party online server is missing the default and paste\": Server has both", async () => {
    const d = playDesktop();
    d.clipboard.text = " wss://pasted.example.net/relay ";
    render(<App platform={d.platform} />);
    await openPlay();
    const join = card("Join a party");
    const server = join.getByLabelText("Server") as HTMLInputElement;
    fireEvent.click(join.getByRole("button", { name: "Paste server" }));
    await waitFor(() => expect(server.value).toBe("wss://pasted.example.net/relay"));
    const revert = join.getByRole("button", { name: "Use default" }) as HTMLButtonElement;
    expect(revert.disabled).toBe(false);
    fireEvent.click(revert);
    expect(server.value).toBe("wss://relay.example.net/relay");
    expect(revert.disabled).toBe(true);
  });
});

// Jakub, 19 Dec 19:58.
describe("Play's defaults and errors", () => {
  it("\"The default should be disabled if it is using the default\": Server and Browser link base", async () => {
    const d = playDesktop({ profile: { ...JAKUB, relayUrl: "", webUrl: "https://relay.example.net" } });
    render(<App platform={d.platform} />);
    await openPlay();
    const host = card("Host a party");
    const web = host.getByLabelText("Browser link base") as HTMLInputElement;
    const revert = () => host.getAllByRole("button", { name: "Use default" }) as HTMLButtonElement[];
    await waitFor(() => expect(revert().map((b) => b.disabled)).toEqual([true, true]));
    fireEvent.change(web, { target: { value: "https://mine.example.net" } });
    expect(revert()[1].disabled).toBe(false);
    fireEvent.click(revert()[1]);
    expect(web.value).toBe("https://relay.example.net");
    expect(revert()[1].disabled).toBe(true);
  });

  // The text is away from the field now, so the field has to show it's the wrong one.
  it("the wrong field has a red edge, in every form and also while it's typed in (stylesheet)", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toContain(".fld[aria-invalid],.fld[aria-invalid]:focus-visible,.fld:has(input[aria-invalid]){border-color:var(--err)}");
  });

  it("\"Errors should appear in status bar\": a wrong address says why there, and goes when it's right", async () => {
    render(<App platform={playDesktop().platform} />);
    await openPlay();
    const said = "Use an address that starts with ws:// or wss://.";
    for (const name of ["Host a party", "Join a party"] as const) {
      const server = card(name).getByLabelText("Server");
      fireEvent.change(server, { target: { value: "http://x" } });
      expect(status().getByText(said)).toBeTruthy();
      expect(card(name).queryByText(said)).toBeNull();
      expect(server.getAttribute("aria-invalid")).toBe("true");
      fireEvent.change(server, { target: { value: "wss://x.example.net" } });
      expect(status().queryByText(said)).toBeNull();
    }
  });
});

describe("AC6, AC8, AC9: the host's lobby", () => {
  it("Online: Lobby code, Close lobby, Copy code, Copy browser link; then Name, Microphone, People; no New code", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    const panel = within(await hostParty(d.host, { ...OPEN, players: [OLA] }));
    expect(panel.getByText("Lobby code")).toBeTruthy();
    expect(panel.getByText("KXR-428")).toBeTruthy();
    for (const b of ["Close lobby", "Copy code", "Copy browser link"]) expect(panel.getByRole("button", { name: b })).toBeTruthy();
    expect(panel.queryByRole("button", { name: /New code/ })).toBeNull();
    expect((panel.getByLabelText("Name") as HTMLInputElement).value).toBe("Jakub");
    expect(panel.getByLabelText("Microphone")).toBeTruthy();
    expect(panel.queryByText("Allowed")).toBeNull();
    expect(panel.getByText("Jakub (you)")).toBeTruthy();
    expect(panel.getByText("Host")).toBeTruthy();
    expect(panel.getByText("Ola")).toBeTruthy();
  });

  // "close lobby could be an cross (x) button only. No need for the label" and the address "a little bit bigger"
  // (Jakub, 19 Dec 21:47).
  it.each(["online", "local"] as const)("%s: Close lobby is an icon with no label", async (choice) => {
    const d = playDesktop({ choice });
    await d.server.start(6767);
    render(<App platform={d.platform} />);
    const panel = within(await hostParty(d.host));
    const close = panel.getByRole("button", { name: "Close lobby" });
    expect(close.textContent).toBe("");
    expect(close.title).toBe("Close lobby");
    expect(close.querySelector("[data-icon=leave]")).toBeTruthy();
    // "the close button should be centered with lobby code/address" (Jakub, 19 Dec 21:51): it shares their row.
    const row = close.parentElement!;
    expect(row.classList.contains("party-row")).toBe(true);
    expect(row.querySelector(choice === "online" ? ".party-code" : ".party-address")).toBeTruthy();
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\n\.row\{[^}]*align-items:center/);
  });

  it("the server address is bigger than the text around it", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(Number(css.match(/\n\.party-address\{font-size:(\d+)px/)![1])).toBeGreaterThanOrEqual(17);
  });

  it("Local: Server address and Copy address; no Local server button (Jakub, 19 Dec 19:58), it's in the sidebar", async () => {
    const d = playDesktop({ choice: "local" });
    await d.server.start(6767);
    render(<App platform={d.platform} />);
    const panel = within(await hostParty(d.host, { status: "open", code: "", joinLink: null, players: [] }));
    expect(panel.getByText("Server address")).toBeTruthy();
    expect(panel.getByRole("button", { name: "192.168.1.20:6767, click to copy" }).textContent).toBe("192.168.1.20:6767");
    fireEvent.click(panel.getByRole("button", { name: "Copy address" }));
    await waitFor(() => expect(d.clipboard.text).toBe("192.168.1.20:6767"));
    expect(panel.queryByRole("button", { name: "Local server" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Local server" }));
    expect(await screen.findByRole("heading", { name: "Local server" })).toBeTruthy();
  });

  it("the project is picked in the Cast; Start recording is off until then", async () => {
    const d = withProject(playDesktop());
    render(<App platform={d.platform} />);
    await hostParty(d.host);
    const start = screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    expect(start.title).toBe("Pick a project first.");
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.castProjects.at(-1)).toBe("a"));
  });
});

describe("AC10: a player's lobby", () => {
  it("shows the host's party, the code, Leave party, the project by name and waits for the host", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    act(() => d.player.emit({
      ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Kuba", me: 2, hostName: "Ola", project: "Night bus - pilot scene",
      people: [{ peer: 2, name: "Kuba", device: "desktop", connected: true }],
      roles: [{ name: "Driver", colour: "#9a6cf0", lines: 8, playedBy: "Ola" }, { name: "Night nurse", colour: "#e8549c", lines: 5, playedBy: "Kuba" }],
    }));
    const panel = within(await screen.findByRole("complementary", { name: "Party" }));
    expect(panel.getByText("Ola's party")).toBeTruthy();
    expect(panel.getByText("KXR-428")).toBeTruthy();
    expect(screen.getByText("Night bus - pilot scene")).toBeTruthy();
    expect(screen.queryByLabelText("Project")).toBeNull();
    expect(screen.getByText("Waiting for Ola to start.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start recording" })).toBeNull();
    // "Leave party should also be just x button" (Jakub, 20 Dec 04:41): as the host's Close lobby, on the code's row.
    const leave = panel.getByRole("button", { name: "Leave party" });
    expect(leave.textContent).toBe("");
    expect(leave.title).toBe("Leave party");
    expect(leave.querySelector("[data-icon=leave]")).toBeTruthy();
    expect(leave.parentElement!.querySelector(".party-code")).toBeTruthy();
    fireEvent.click(leave);
    expect(d.player.leaves).toBe(1);
    expect(await screen.findByRole("form", { name: "Join a party" })).toBeTruthy();
  });
});

// "On the browser, we can move the connected icons to the right since the player cannot see the kick player button"
// (Jakub, 19 Dec 22:11). The host's own row keeps the space, so its dot lines up with the players' above their crosses.
describe("People: the connection statuses", () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>(".lobby-side .person")];
  const lastIsDot = () => rows().map((r) => r.lastElementChild!.getAttribute("data-status") === "connected");
  const columns = () => rows().map((r) => r.style.gridTemplateColumns.replace("minmax(0, 1fr)", "name").split(" ").length);

  it.each([["browser", browser], ["desktop", playDesktop]] as const)("are at the right edge for a %s player", async (where, make) => {
    const d = make();
    render(<App platform={d.platform} />);
    if (where === "desktop") await openPlay();
    await act(async () => {});
    act(() => d.player.emit({ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Kuba", me: 2, hostName: "Ola", people: [{ peer: 2, name: "Kuba", device: "browser", connected: true }] }));
    await screen.findByText("Kuba (you)");
    expect(lastIsDot()).toEqual([true, true]);
    expect(columns()).toEqual([3, 3]);
  });

  it("leave room for the cross in the host's lobby", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await hostParty(d.host, { ...OPEN, players: [OLA] });
    expect(lastIsDot()).toEqual([false, false]);
    expect(columns()).toEqual([4, 4]);
  });
});

describe("AC11 and AC12: Singleplayer", () => {
  it("every character is played by You, Start recording opens Record, Change mode goes back to the cards", async () => {
    const d = withProject(playDesktop());
    render(<App platform={d.platform} />);
    const panel = within(await startSolo());
    expect(panel.getByText("Singleplayer")).toBeTruthy();
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(screen.getAllByText("You")).toHaveLength(2));
    fireEvent.click(panel.getByRole("button", { name: "Change mode" }));
    expect(await screen.findByRole("region", { name: "Singleplayer" })).toBeTruthy();
    await startSolo();
    await waitFor(() => expect((screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    expect(await screen.findByText("Hi")).toBeTruthy();
  });

  it("Close lobby goes back to the cards, after asking when people are in it", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    const panel = within(await hostParty(d.host, { ...OPEN, players: [OLA] }));
    fireEvent.click(panel.getByRole("button", { name: "Close lobby" }));
    fireEvent.click(await screen.findByRole("button", { name: "Close the lobby" }));
    expect(d.host.leaves).toBe(1);
    expect(await screen.findByRole("form", { name: "Host a party" })).toBeTruthy();
  });
});

const lobbyStatus = () => within(document.querySelector(".footer-status") as HTMLElement);

describe("AC13: Name in the lobby renames you for everyone", () => {
  it("the host's new name goes to the party; a taken one is refused in the Join card's words", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    const panel = within(await hostParty(d.host, { ...OPEN, players: [OLA], name: "Jakub" }));
    const name = panel.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Ola" } });
    fireEvent.blur(name);
    expect(d.host.renames).toEqual(["Ola"]);
    act(() => d.host.emit({ renameError: "name_taken" }));
    // In the status bar, not under the field (Jakub, 19 Dec 22:08).
    expect(await lobbyStatus().findByText("Ola is taken. Pick another name.")).toBeTruthy();
    expect(panel.queryByText(/is taken/)).toBeNull();
    expect(name.getAttribute("aria-invalid")).toBe("true");
    // The lobby's own status stays beside it.
    expect(messages()).toEqual(["Ola is taken. Pick another name.", "No project is picked."]);
    fireEvent.change(name, { target: { value: "Kuba" } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(d.host.renames).toEqual(["Ola", "Kuba"]);
    act(() => d.host.emit({ renameError: null, name: "Kuba" }));
    expect(await panel.findByText("Kuba (you)")).toBeTruthy();
    expect(lobbyStatus().queryByText(/is taken/)).toBeNull();
  });

  it("a player renames through their party", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    act(() => d.player.emit({ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Kuba", me: 2, hostName: "Ola", people: [{ peer: 2, name: "Kuba", device: "desktop", connected: true }] }));
    const panel = within(await screen.findByRole("complementary", { name: "Party" }));
    const name = panel.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Kuba K" } });
    fireEvent.blur(name);
    expect(d.player.renames).toEqual(["Kuba K"]);
    act(() => d.player.emit({ renameError: "name_taken" }));
    expect(await lobbyStatus().findByText("Kuba K is taken. Pick another name.")).toBeTruthy();
    expect(panel.queryByText(/is taken/)).toBeNull();
    expect(messages()).toEqual(["Kuba K is taken. Pick another name.", "Waiting for Ola to start."]);
  });

  it("in Singleplayer it is just saved", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    const panel = within(await startSolo());
    const name = panel.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Kuba" } });
    fireEvent.blur(name);
    await waitFor(() => expect(d.profile.saved.at(-1)?.name).toBe("Kuba"));
  });
});

describe("AC14: Use default is always the revert icon (Jakub, 19 Dec)", () => {
  const SRC = resolve(__dirname, "../../client/ui/src");
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });

  it("no button says Use default (or Use online) as text", () => {
    const texts = files(SRC).filter((f) => />\s*Use (default|online)\s*</.test(readFileSync(f, "utf8")));
    expect(texts).toEqual([]);
  });

  it("the Use default buttons on the cards are square, with the icon and the name", async () => {
    render(<App platform={playDesktop().platform} />);
    await openPlay();
    const b = (await card("Host a party").findAllByRole("button", { name: "Use default" }))[0];
    expect(b.textContent).toBe("");
    expect(b.title).toBe("Use default");
    expect(b.className).toBe("fld-btn");
    expect(b.querySelector('[data-icon="default"]')).toBeTruthy();
    const css = readFileSync(resolve(SRC, "components/app.css"), "utf8");
    expect(css).toMatch(/\.fld-btn\{[^}]*min-width:28px;height:28px;padding:0;/);
  });
});
