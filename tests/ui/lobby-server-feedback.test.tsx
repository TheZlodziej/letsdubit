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
import { hostingDesktop, JAKUB } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const rule = (sel: string) => css.split("}").find((r) => r.split("{")[0].split(",").map((x) => x.trim()).includes(sel)) ?? "";
const OPEN = { status: "open" as const, code: "KXR-428", joinLink: null, players: [] };
const OLA = { peer: 2, name: "Ola", device: "browser" as const, connected: true, micReady: true };
const SAM = { peer: 3, name: "Sam", device: "desktop" as const, connected: true, micReady: true };
const btn = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const panel = () => screen.getByRole("complementary", { name: "Lobby" });

async function openHost(d: ReturnType<typeof hostingDesktop>) {
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
  await screen.findByRole("radiogroup", { name: "Where to host" });
}
async function openServerTab() {
  fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
  await screen.findByRole("heading", { level: 1, name: "Local server" });
}

describe("Lobby (DUB-25)", () => {
  it("the start button says Start recording when dubbing alone", async () => {
    await openHost(hostingDesktop(JAKUB, "alone"));
    expect(btn("Start recording")).toBeTruthy();
    expect(screen.queryByText("Dub alone", { selector: "button, button *" })).toBeNull();
  });

  it("with the local server off: a full-width Open Local server and no 'is off' line", async () => {
    await openHost(hostingDesktop(JAKUB, "local"));
    expect(within(panel()).queryByText(/local server is off/i)).toBeNull();
    const open = btn("Open Local server");
    expect(open.classList.contains("code-make")).toBe(true);
    expect(rule(".code-make")).toContain("width:100%");
  });

  // 16 Dec 23:05 the lobby showed no server address: the code was what players needed. DUB-31 (17 Dec 16:13)
  // drops the local code, so the address players join takes its place once the lobby is open; there is still no
  // Party server field.
  it("with the local server on: no Party server field, and no address until the lobby is open", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    await openHost(d);
    await within(panel()).findByRole("button", { name: "Open the lobby" });
    expect(within(panel()).queryByLabelText(/Party server/)).toBeNull();
    expect(panel().textContent).not.toContain("ws://");
  });

  it("New code makes the party again on the same server, online too", async () => {
    const d = hostingDesktop(JAKUB, "online");
    await openHost(d);
    act(() => d.host.emit(OPEN));
    fireEvent.click(btn("New code"));
    await waitFor(() => expect(d.host.newCodes).toEqual([JAKUB.relayUrl]));
  });

  // As a confirm dialog (Jakub, 16 Dec 23:06): "Are you sure you want to regenerate the code? Following users
  // will be disconnected: ...".
  // Online: a local lobby has no code to renew (DUB-31).
  it("New code with people connected asks in a dialog who will be disconnected", async () => {
    const d = hostingDesktop(JAKUB, "online");
    await openHost(d);
    act(() => d.host.emit({ ...OPEN, players: [OLA, SAM, { ...SAM, peer: 4, name: "Kim", connected: false }] }));
    fireEvent.click(btn("New code"));
    expect(d.host.newCodes).toEqual([]);
    const ask = screen.getByRole("alertdialog", { name: "Make a new code?" });
    expect(ask.textContent).toContain("These people will be disconnected:");
    expect(within(ask).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Ola", "Sam"]);
    expect(within(panel()).queryByRole("alert")).toBeNull();
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.host.newCodes).toEqual([]);
    fireEvent.click(btn("New code"));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Make a new code" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(d.host.newCodes).toEqual([JAKUB.relayUrl]));
  });
});

describe("Local server tab (DUB-25)", () => {
  it("starting the server picks Local network and makes a code", async () => {
    const d = hostingDesktop(JAKUB, "online");
    render(<App platform={d.platform} />);
    await openServerTab();
    fireEvent.change(screen.getByLabelText("Port"), { target: { value: "7788" } });
    fireEvent.click(btn("Start"));
    await waitFor(() => expect(d.host.started).toEqual(["ws://127.0.0.1:7788"]));
    expect(d.hosting.saved).toEqual(["local"]);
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
