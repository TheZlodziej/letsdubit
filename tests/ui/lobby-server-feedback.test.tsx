// DUB-25 (Jakub, 16 Dec 22:51): "Dub alone button should not be called Dub alone", "Open local server button
// should be full width ... doesn't need the label", "When the server is local, make it uneditable input",
// "starts a local server ... automatically should generate a code ... regenerate ... notification that they
// will be disconnected", "Local server tab needs redesign ... logs on the bottom ... connected users list ...
// full URL ... Status icon ... big red button".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { hostingDesktop, JAKUB, playDesktop } from "./fakes/platform";
import { card, openPlay, startSolo } from "./fakes/play";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const rule = (sel: string) => css.split("}").find((r) => r.split("{")[0].split(",").map((x) => x.trim()).includes(sel)) ?? "";
const OPEN = { status: "open" as const, code: "KXR-428", joinLink: null, players: [] };
const OLA = { peer: 2, name: "Ola", device: "browser" as const, connected: true, micReady: true };
const SAM = { peer: 3, name: "Sam", device: "desktop" as const, connected: true, micReady: true };
const btn = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

async function openHost(d: ReturnType<typeof hostingDesktop>) {
  render(<App platform={d.platform} />);
  await openPlay();
}
async function openServerTab() {
  fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
  await screen.findByRole("heading", { level: 1, name: "Local server" });
}

describe("Lobby (DUB-25)", () => {
  it("the start button says Start recording in Singleplayer", async () => {
    render(<App platform={playDesktop().platform} />);
    await startSolo();
    expect(btn("Start recording")).toBeTruthy();
    expect(screen.queryByText("Dub alone", { selector: "button, button *" })).toBeNull();
  });

  it("with the local server off: a full-width Open Local server and no 'is off' line", async () => {
    await openHost(hostingDesktop(JAKUB, "local"));
    expect(card("Host a party").queryByText(/local server is off/i)).toBeNull();
    const open = btn("Open Local server");
    expect(open.classList.contains("play-card-go")).toBe(true);
    expect(rule(".play-card-go")).toContain("width:100%");
  });

  // DUB-36: New code is gone from the lobby (Jakub, 19 Dec 12:03, answer 2).
  it("the lobby has no New code", async () => {
    const d = hostingDesktop(JAKUB, "online");
    await openHost(d);
    fireEvent.click(btn("Host party"));
    act(() => d.host.emit({ ...OPEN, players: [OLA, SAM] }));
    await screen.findByRole("complementary", { name: "Party" });
    expect(screen.queryByRole("button", { name: /New code/ })).toBeNull();
  });
});

describe("Local server tab (DUB-25)", () => {
  // Was "makes a code" (DUB-25). "when hosting a game and pressing start server, i do not want the lobby to
  // automatically open" (Jakub, 19 Dec 20:12).
  it("starting the server opens no lobby", async () => {
    const d = hostingDesktop(JAKUB, "online");
    render(<App platform={d.platform} />);
    await openServerTab();
    fireEvent.change(screen.getByLabelText("Port"), { target: { value: "7788" } });
    fireEvent.click(btn("Start"));
    await within(screen.getByRole("main")).findByText("Running");
    expect(d.host.started).toEqual([]);
    expect(d.hosting.saved).toEqual([]);
    expect(screen.getByRole("heading", { level: 1, name: "Local server" })).toBeTruthy();
  });

  it("starting the server while a party runs makes no second code", async () => {
    const d = hostingDesktop(JAKUB, "online");
    render(<App platform={d.platform} />);
    act(() => d.host.emit(OPEN));
    await openServerTab();
    fireEvent.click(btn("Start"));
    await within(screen.getByRole("main")).findByText("Running");
    expect(d.host.started).toEqual([]);
  });

  it("the right pane has the status, the full addresses, a big red Stop and who is connected; the log shows below", async () => {
    const d = hostingDesktop();
    await d.server.start(7777);
    d.server.state.people = [{ id: 2, name: "Ola", role: "player", device: "browser", address: "192.168.1.31", since: Date.now() - 5_000 }];
    d.server.lines = [{ at: Date.now(), text: "Ola joined KXR-428" }];
    render(<App platform={d.platform} />);
    await openServerTab();
    const side = await screen.findByRole("complementary", { name: "Server" });
    expect(within(side).getByRole("status").textContent).toContain("Running");
    expect(within(side).getByRole("status").querySelector("svg")).toBeTruthy();
    // The address is the port field's mask, with Copy next to it (Jakub, 16 Dec 23:56).
    // No ws:// since Jakub's 17 Dec 20:23 note: the field is for the websocket and the website both.
    expect(within(side).getByText("192.168.1.20:")).toBeTruthy();
    const stop = within(side).getByRole("button", { name: "Stop" });
    // A plain danger button since Jakub's 23:05 feedback (server-panel-feedback.test.tsx).
    expect(stop.classList.contains("danger")).toBe(true);
    expect(within(within(side).getByRole("table", { name: "Connected" })).getByText("Ola")).toBeTruthy();
    expect(await within(screen.getByRole("log", { name: "Server log" })).findByText("Ola joined KXR-428")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Show logs/ })).toBeNull();
    expect(screen.queryByText(/firewall/i)).toBeNull();
  });

  it("stopped: the status says so and there is no Stop", async () => {
    render(<App platform={hostingDesktop().platform} />);
    await openServerTab();
    const side = await screen.findByRole("complementary", { name: "Server" });
    expect(within(side).getByRole("status").textContent).toContain("Stopped");
    expect(within(side).queryByRole("button", { name: "Stop" })).toBeNull();
  });
});
