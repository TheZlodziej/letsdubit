// DUB-25, second round (Jakub, 16 Dec 23:05): "remove microphone icon from Start recording", "add splitters
// to the server panel", "server status icons", "Stop red button should be plain error/danger severity button",
// "you do not allow to enter interface (default should be * = all interfaces)", "I meant it to be full width
// not higher", "Party code should be centered and the buttons should take up full available space".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { hostingDesktop, JAKUB } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const rule = (sel: string) => css.split("}").find((r) => r.split("{")[0].split(",").map((x) => x.trim()).includes(sel)) ?? "";
const OPEN = { status: "open" as const, code: "KXR-428", joinLink: null, players: [] };
const btn = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const panel = () => screen.getByRole("complementary", { name: "Lobby" });

async function openHost(d: ReturnType<typeof hostingDesktop>) {
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
  await screen.findByRole("radiogroup", { name: "Where to host" });
}
async function openServerTab(d: ReturnType<typeof hostingDesktop>) {
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
  await screen.findByRole("heading", { level: 1, name: "Local server" });
}

describe("Lobby, second round (DUB-25)", () => {
  it("Start recording has no microphone icon", async () => {
    await openHost(hostingDesktop(JAKUB, "alone"));
    expect(btn("Start recording").querySelector("svg")).toBeNull();
  });

  it("the code is centred and Copy code and New code share the full width", async () => {
    const d = hostingDesktop(JAKUB, "online");
    await openHost(d);
    act(() => d.host.emit(OPEN));
    const row = btn("Copy lobby code").parentElement!;
    expect(row.classList.contains("code-actions")).toBe(true);
    expect(row.contains(btn("New code"))).toBe(true);
    expect(rule(".code")).toContain("text-align:center");
    expect(rule(".code-actions")).toContain("display:flex");
    expect(rule(".code-actions .btn")).toContain("flex:1");
    expect(rule(".code-actions .btn")).toContain("justify-content:center");
    expect(within(panel()).getByRole("button", { name: "KXR-428, click to copy" }).classList.contains("code")).toBe(true);
  });
});

describe("Local server tab, second round (DUB-25)", () => {
  it("has a splitter between the log and the right pane", async () => {
    const d = hostingDesktop();
    await openServerTab(d);
    const bar = screen.getByRole("separator", { name: "Resize server panel" });
    const side = screen.getByRole("complementary", { name: "Server" });
    expect(bar.nextElementSibling).toBe(side);
    fireEvent.keyDown(bar, { key: "ArrowLeft" });
    expect(Number(bar.getAttribute("aria-valuenow"))).toBeGreaterThan(380);
  });

  // The settings moved to the right pane and the log fills the main one (Jakub, 16 Dec 23:32).
  it("has no splitter above the log any more", async () => {
    await openServerTab(hostingDesktop());
    expect(screen.queryByRole("separator", { name: "Resize server settings" })).toBeNull();
  });

  // Simpler icons (Jakub, 16 Dec 23:56): a circle with one mark, two shapes at most.
  // Since Jakub's mock (17 Dec 19:53): a pill with a dot, green while running.
  it("the status is a pill with a dot, green while running", async () => {
    const d = hostingDesktop();
    await openServerTab(d);
    const side = await screen.findByRole("complementary", { name: "Server" });
    const pill = within(side).getByRole("status");
    expect(pill.className).toBe("srv-pill");
    expect(pill.hasAttribute("data-running")).toBe(false);
    fireEvent.click(btn("Start"));
    await waitFor(() => expect(within(side).getByRole("status").hasAttribute("data-running")).toBe(true));
    expect(rule(".srv-pill[data-running]")).toContain("color:var(--ok)");
    expect(rule(".srv-pill::before")).toContain("border-radius:50%");
  });

  // Since Jakub's mock (17 Dec 19:53): Stop sits in the panel's header, at its own width, with a square.
  it("Stop is a plain danger button in the header, the usual height", async () => {
    const d = hostingDesktop();
    await d.server.start(7777);
    await openServerTab(d);
    const stop = await within(await screen.findByRole("complementary", { name: "Server" })).findByRole("button", { name: "Stop" });
    expect(stop.className).toBe("btn danger");
    expect(stop.closest(".srv-head")).toBeTruthy();
    expect(stop.querySelector('[data-icon="stop"]')).toBeTruthy();
    expect(rule(".btn.danger")).toContain("color:var(--rec-text)");
    expect(rule(".btn.danger")).not.toContain("height");
    expect(css).not.toContain(".btn-stop");
  });

  // The Interface field is gone (Jakub, 16 Dec 23:56): the server listens on every interface.
  it("has no Interface field", async () => {
    await openServerTab(hostingDesktop());
    expect(screen.queryByLabelText("Interface")).toBeNull();
  });
});

// Third round (Jakub, 16 Dec 23:32): "when stopping server and there is more than one user, display a warning
// (dialog confirmation) too", "Make logs span middle pane ... move the server configuration to the right pane.
// The start button should change into stop button", "Logs should automatically scroll to the end (unless moved)".
describe("Local server tab, third round (DUB-25)", () => {
  const people = [
    { id: 1, name: "Jakub", role: "host" as const, device: "desktop" as const, address: "127.0.0.1", since: Date.now() },
    { id: 2, name: "Ola", role: "player" as const, device: "browser" as const, address: "192.168.1.31", since: Date.now() },
    { id: 3, name: "Sam", role: "player" as const, device: "desktop" as const, address: "192.168.1.32", since: Date.now() },
  ];

  it("Stop with people on the server asks who will be disconnected", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    d.server.state.people = people;
    render(<App platform={d.platform} />);
    act(() => d.host.emit({ ...OPEN, players: [{ peer: 2, name: "Ola", device: "browser", connected: true, micReady: true }] }));
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    const side = await screen.findByRole("complementary", { name: "Server" });
    await within(side).findByText("Ola");
    const stop = within(side).getByRole("button", { name: "Stop" }) as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
    fireEvent.click(stop);
    const ask = screen.getByRole("alertdialog", { name: "Stop the server?" });
    expect(ask.textContent).toContain("These people will be disconnected:");
    expect(within(ask).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Ola", "Sam"]);
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(d.server.stops).toBe(0);
    fireEvent.click(stop);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Stop the server" }));
    await waitFor(() => expect(d.server.stops).toBe(1));
    expect(d.host.leaves).toBe(1);
  });

  it("Stop with only you on the server stops at once", async () => {
    const d = hostingDesktop();
    await d.server.start(7777);
    d.server.state.people = [people[0]];
    await openServerTab(d);
    fireEvent.click(await within(await screen.findByRole("complementary", { name: "Server" })).findByRole("button", { name: "Stop" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(d.server.stops).toBe(1));
  });

  it("the settings are in the right pane, and Start turns into Stop in the same place", async () => {
    const d = hostingDesktop();
    await openServerTab(d);
    const side = await screen.findByRole("complementary", { name: "Server" });
    expect(within(side).getByLabelText("Port")).toBeTruthy();
    const start = within(side).getByRole("button", { name: "Start" });
    expect(start.closest(".srv-head")).toBeTruthy();
    fireEvent.click(start);
    const stop = await within(side).findByRole("button", { name: "Stop" });
    expect(stop.closest(".srv-head")).toBeTruthy();
    expect(within(side).queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("the log is the whole main pane", async () => {
    await openServerTab(hostingDesktop());
    const main = document.querySelector(".srv-main")!;
    expect(main.querySelector("#srv-port")).toBeNull();
    expect(main.querySelector('[role="log"]')).toBeTruthy();
    expect(rule(".srv-log")).toContain("flex:1");
  });

  it("the log follows new lines, unless you scrolled up", async () => {
    const d = hostingDesktop();
    await d.server.start(7777);
    d.server.lines = [{ at: Date.now(), text: "one" }];
    await openServerTab(d);
    const log = await screen.findByRole("log", { name: "Server log" });
    await within(log).findByText("one");
    // jsdom has no layout: give the log a size.
    Object.defineProperty(log, "clientHeight", { configurable: true, value: 100 });
    let height = 500;
    Object.defineProperty(log, "scrollHeight", { configurable: true, get: () => height });
    d.server.lines = [...d.server.lines, { at: Date.now(), text: "two" }];
    await within(log).findByText("two", {}, { timeout: 3000 });
    expect(log.scrollTop).toBe(500);
    // Scrolled up: it stays.
    log.scrollTop = 100;
    fireEvent.scroll(log);
    height = 600;
    d.server.lines = [...d.server.lines, { at: Date.now(), text: "three" }];
    await within(log).findByText("three", {}, { timeout: 3000 });
    expect(log.scrollTop).toBe(100);
    // Back at the end: it follows again.
    log.scrollTop = 500;
    fireEvent.scroll(log);
    height = 700;
    d.server.lines = [...d.server.lines, { at: Date.now(), text: "four" }];
    await within(log).findByText("four", {}, { timeout: 3000 });
    expect(log.scrollTop).toBe(700);
  });
});

// Jakub (16 Dec 23:34): "clicking on party code should copy it automatically".
describe("Party code (DUB-25)", () => {
  it("clicking the code copies it", async () => {
    const d = hostingDesktop(JAKUB, "online");
    await openHost(d);
    act(() => d.host.emit(OPEN));
    const code = within(panel()).getByRole("button", { name: "KXR-428, click to copy" });
    expect(code.classList.contains("code")).toBe(true);
    fireEvent.click(code);
    await waitFor(() => expect(d.clipboard.text).toBe("KXR-428"));
    expect(await screen.findByText("Code copied")).toBeTruthy();
    expect(rule(".code")).toContain("cursor:pointer");
  });
});

// Fourth round (Jakub, 16 Dec 23:56): "name the column with connection time", "Make the port input a mask for
// {my address}:<input> (default 6767)", "remove input that appears after creating the server and instead add
// copy button next to the input".
describe("Local server tab, fourth round (DUB-25)", () => {
  it("the connected list has column names, one for how long they've been connected", async () => {
    const d = hostingDesktop();
    await d.server.start(7777);
    d.server.state.people = [{ id: 2, name: "Ola", role: "player", device: "browser", address: "192.168.1.31", since: Date.now() }];
    await openServerTab(d);
    const list = await screen.findByRole("table", { name: "Connected" });
    expect(within(list).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Name", "Connected for", ""]);
  });

  it("the port sits behind this computer's address, 6767 by default, with Copy next to it", async () => {
    const d = hostingDesktop();
    await openServerTab(d);
    const side = await screen.findByRole("complementary", { name: "Server" });
    const port = within(side).getByLabelText("Port") as HTMLInputElement;
    expect(port.value).toBe("6767");
    const field = port.closest(".fld-mask")!;
    expect(field.textContent).toContain("ws://192.168.1.20:");
    const copy = within(side).getByRole("button", { name: "Copy server address" }) as HTMLButtonElement;
    expect(field.parentElement!.contains(copy)).toBe(true);
    expect(copy.disabled).toBe(true);
    fireEvent.change(port, { target: { value: "7790" } });
    fireEvent.click(btn("Start"));
    await within(side).findByText("Running");
    expect(port.disabled).toBe(true);
    expect(copy.disabled).toBe(false);
    fireEvent.click(copy);
    await waitFor(() => expect(d.clipboard.text).toBe("ws://192.168.1.20:7790"));
    expect(await screen.findByText("Address copied")).toBeTruthy();
  });

  it("no address field appears once the server runs", async () => {
    const d = hostingDesktop();
    await d.server.start(7777);
    await openServerTab(d);
    const side = await screen.findByRole("complementary", { name: "Server" });
    await within(side).findByText("Running");
    expect(within(side).queryByDisplayValue(/^ws:/)).toBeNull();
    expect(rule(".fld-mask")).toContain("display:flex");
  });
});

// Jakub (17 Dec 00:47): "Port label should be changed into something else like Server address".
describe("Server address label (DUB-25)", () => {
  it("the field is labelled Server address, not Port", async () => {
    await openServerTab(hostingDesktop());
    const side = await screen.findByRole("complementary", { name: "Server" });
    // The card's title since Jakub's mock (17 Dec 19:53).
    const card = within(side).getByRole("group", { name: "Server address" });
    expect(within(card).getByLabelText("Port")).toBeTruthy();
    expect(within(side).queryByText("Port", { selector: "label" })).toBeNull();
  });
});
