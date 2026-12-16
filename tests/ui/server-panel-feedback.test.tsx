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
    expect(within(panel()).getByText("KXR-428").classList.contains("code")).toBe(true);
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

  it("the status has its own icon for running and stopped", async () => {
    const d = hostingDesktop();
    await openServerTab(d);
    const side = await screen.findByRole("complementary", { name: "Server" });
    expect(within(side).getByRole("status").querySelector('[data-icon="server-off"]')).toBeTruthy();
    fireEvent.click(btn("Start"));
    await within(side).findByText("Running");
    expect(within(side).getByRole("status").querySelector('[data-icon="server-on"]')).toBeTruthy();
  });

  it("Stop is a plain danger button: full width, the usual height", async () => {
    const d = hostingDesktop();
    await d.server.start(7777);
    await openServerTab(d);
    const stop = await within(await screen.findByRole("complementary", { name: "Server" })).findByRole("button", { name: "Stop" });
    expect(stop.className).toBe("btn danger");
    expect(rule(".btn.danger")).toContain("color:var(--rec-text)");
    expect(rule(".btn.danger")).not.toContain("height");
    expect(rule(".srv-top .btn.danger")).toContain("width:100%");
    expect(rule(".srv-top .btn.danger")).not.toContain("height");
    expect(css).not.toContain(".btn-stop");
  });

  it("the interface is * (every interface) unless you type one", async () => {
    const d = hostingDesktop();
    await openServerTab(d);
    const iface = screen.getByLabelText("Interface") as HTMLInputElement;
    expect(iface.value).toBe("*");
    fireEvent.click(btn("Start"));
    await waitFor(() => expect(d.server.ifaces).toEqual(["*"]));
  });

  it("a typed interface is used, the code is made on it, and a wrong one says why", async () => {
    const d = hostingDesktop(JAKUB, "online");
    await openServerTab(d);
    const iface = screen.getByLabelText("Interface") as HTMLInputElement;
    fireEvent.change(iface, { target: { value: "my laptop" } });
    expect(screen.getByText("Use * or an IP address, like 192.168.1.20")).toBeTruthy();
    expect(btn("Start").disabled).toBe(true);
    fireEvent.change(iface, { target: { value: "192.168.1.20" } });
    fireEvent.click(btn("Start"));
    await waitFor(() => expect(d.server.ifaces).toEqual(["192.168.1.20"]));
    await waitFor(() => expect(d.host.started).toEqual(["ws://192.168.1.20:7777"]));
    expect(iface.disabled).toBe(true);
  });
});
