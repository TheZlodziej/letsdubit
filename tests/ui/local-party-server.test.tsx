// Jakub, 20 Dec 05:10: "host a party local button should automatically start local server. The Local server pane
// should be hidden until the server is started. Stop server should also close the lobby ... Closing a lobby should
// also close the server." (DUB-50)
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { hostingDesktop, JAKUB } from "./fakes/platform";
import { card, hostParty, openPlay, openServerTab } from "./fakes/play";

const OLA = { peer: 2, name: "Ola", device: "browser" as const, connected: true };
const tab = () => screen.queryByRole("link", { name: "Local server" });
const host = () => card("Host a party");
const go = () => host().getByRole("button", { name: "Host party" }) as HTMLButtonElement;
const port = () => host().getByLabelText("Port") as HTMLInputElement;
const bar = () => document.querySelector(".footer-status")!.textContent;

async function play(choice: "local" | "online" = "local") {
  const d = hostingDesktop(JAKUB, choice);
  render(<App platform={d.platform} />);
  await openPlay();
  return d;
}

describe("Host party on Local starts the server (DUB-50)", () => {
  it("starts it with the web app, then opens the lobby on it; only then is Local server in the sidebar", async () => {
    const d = await play();
    expect(tab()).toBeNull();
    await hostParty(d.host);
    expect(d.server.started).toEqual([6767]);
    expect(d.server.webs).toEqual([true]);
    expect(d.host.started).toEqual(["ws://127.0.0.1:6767"]);
    expect(tab()).toBeTruthy();
  });

  it("the Host card has the port behind this computer's address; a port in use says so and opens no lobby", async () => {
    const d = await play();
    await waitFor(() => expect(port().closest(".fld-mask")!.textContent).toBe("192.168.1.20:"));
    expect(host().getByText("Server address", { selector: "label" })).toBeTruthy();
    expect(port().value).toBe("6767");
    d.server.failStart = "@port_used\u001fport\u001f6767";
    fireEvent.click(go());
    await waitFor(() => expect(bar()).toBe("Failed to start the party because port 6767 is in use (pick another)."));
    expect(port().getAttribute("aria-invalid")).toBe("true");
    expect(d.host.started).toEqual([]);
    expect(tab()).toBeNull();
    fireEvent.change(port(), { target: { value: "7788" } });
    expect(bar()).toBe("");
    await hostParty(d.host);
    expect(d.host.started).toEqual(["ws://127.0.0.1:7788"]);
    // The port stays for the next party.
    fireEvent.click(screen.getByRole("button", { name: "Close lobby" }));
    await waitFor(() => expect(port().value).toBe("7788"));
  });

  it("a port that isn't 1024 to 65535 keeps Host party off", async () => {
    await play();
    fireEvent.change(port(), { target: { value: "80" } });
    expect(bar()).toBe("Use a port from 1024 to 65535.");
    expect(go().disabled).toBe(true);
  });

  it("Online starts no server, and closing its lobby stops none", async () => {
    const d = await play("online");
    await hostParty(d.host);
    fireEvent.click(screen.getByRole("button", { name: "Close lobby" }));
    await waitFor(() => expect(d.host.leaves).toBe(1));
    expect(d.server.started).toEqual([]);
    expect(d.server.stops).toBe(0);
  });
});

describe("Closing one closes both (DUB-50)", () => {
  it("Close lobby stops the server, and Local server leaves the sidebar", async () => {
    const d = await play();
    await hostParty(d.host);
    fireEvent.click(screen.getByRole("button", { name: "Close lobby" }));
    await waitFor(() => expect(tab()).toBeNull());
    expect([d.host.leaves, d.server.stops]).toEqual([1, 1]);
  });

  it("so does closing it after the warning, when people are in it", async () => {
    const d = await play();
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
    fireEvent.click(screen.getByRole("button", { name: "Close lobby" }));
    expect(d.server.stops).toBe(0);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Close the lobby" }));
    await waitFor(() => expect([d.host.leaves, d.server.stops]).toEqual([1, 1]));
  });

  it("Stop on the tab closes the lobby first, goes to Play, and Back doesn't lead to the tab", async () => {
    const d = await play();
    await hostParty(d.host);
    await openServerTab();
    const order: string[] = [];
    const [leave, stop] = [d.host.leave.bind(d.host), d.server.stop.bind(d.server)];
    d.host.leave = async () => { order.push("lobby"); await leave(); };
    d.server.stop = async () => { order.push("server"); await stop(); };
    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    await screen.findByRole("heading", { name: "Play" });
    expect(order).toEqual(["lobby", "server"]);
    expect(tab()).toBeNull();
    // To the page before the party: it was off until DUB-163.
    await waitFor(() => expect(screen.getByRole("button", { name: "Back" }).title).toBe("Back to Projects"));
  });

  it("a lobby that ends by itself stops its server", async () => {
    const d = await play();
    await hostParty(d.host);
    act(() => d.host.emit({ status: "closed", code: null, players: [] }));
    await waitFor(() => expect(d.server.stops).toBe(1));
    expect(await screen.findByText("The lobby closed. Host a new party.")).toBeTruthy();
    await waitFor(() => expect(tab()).toBeNull());
  });
});
