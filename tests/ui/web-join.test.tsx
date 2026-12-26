// DUB-36, Jakub, 19 Dec 20:12: "web version without sidebar (no need since it cannot really change anything)";
// "web version of the app should allow to switch from Online to Local (and change the input to be ip address then with
// default and just prot to enter [mask])".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { MemoryJoinServer, browser } from "./fakes/platform";

const SITE = { protocol: "https:", hostname: "play.letsdubit.pl", port: "" };
const LAN = { protocol: "https:", hostname: "192.168.1.20", port: "7788" };

function open(page: typeof SITE, o: { code?: string; saved?: string } = {}) {
  const b = browser(o.code, "Ola");
  const joinServer = new MemoryJoinServer(o.saved ?? null);
  render(<App platform={{ ...b.platform, page, joinServer }} />);
  return { ...b, joinServer };
}
const radio = (name: string) => screen.getByRole("radio", { name });
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
const type = (label: string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
const join = () => screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement;

describe("The web version has no sidebar", () => {
  it("in the lobby, on Progress, on Record and on Result", async () => {
    const b = open(SITE, { code: "KXR-428" });
    b.player.clipFiles = [{ line: { id: "1", character: "v", startMs: 2000, endMs: 3000, text: "Go" }, leadMs: 2000, url: "blob:1" }];
    const none = () => expect(screen.queryByRole("navigation", { name: "App" })).toBeNull();
    const roles = [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola" }];
    act(() => b.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles }));
    await screen.findByRole("complementary", { name: "Party" });
    none();
    act(() => b.player.emit({ recording: true }));
    const record = await screen.findByRole("button", { name: "Record your lines" });
    none();
    fireEvent.click(record);
    await screen.findByRole("navigation", { name: "Your lines" });
    none();
    act(() => b.player.emit({ recording: false, result: { got: 0, of: 0 } }));
    fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
    await screen.findByRole("complementary", { name: "Party" });
    none();
  });
});

describe("Getting around without the sidebar", () => {
  it("Back from Progress to the lobby, and Forward to Progress again", async () => {
    const b = open(SITE, { code: "KXR-428" });
    act(() => b.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Sam" }] }));
    await screen.findByRole("complementary", { name: "Party" });
    act(() => b.player.emit({ recording: true }));
    await screen.findByRole("table", { name: "Progress" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("complementary", { name: "Party" });
    await waitFor(() => expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Forward" }));
    expect(await screen.findByRole("table", { name: "Progress" })).toBeTruthy();
  });
});

describe("The web version joins Online or Local", () => {
  it("on the website: Online with the code first; Local takes the address, with the port filled in", async () => {
    const b = open(SITE);
    expect((await screen.findByRole("radio", { name: "Online" })).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByLabelText("Lobby code")).toBeTruthy();
    fireEvent.click(radio("Local"));
    expect(screen.queryByLabelText("Lobby code")).toBeNull();
    expect([value("Server address"), value("Port")]).toEqual(["192.168.", "6767"]);
    expect(join().disabled).toBe(true);
    type("Server address", "192.168.1.20");
    type("Port", "7000");
    await waitFor(() => expect(join().disabled).toBe(false));
    fireEvent.click(join());
    expect(b.player.joins).toEqual([{ code: "", name: "Ola", server: "wss://192.168.1.20:7000" }]);
    expect(b.joinServer.saved).toEqual(["wss://192.168.1.20:7000"]);
  });

  it("on a local server's own page: Local with its address, over wss as the page is https", async () => {
    const b = open(LAN);
    expect((await screen.findByRole("radio", { name: "Local" })).getAttribute("aria-checked")).toBe("true");
    expect([value("Server address"), value("Port")]).toEqual(["192.168.1.20", "7788"]);
    await waitFor(() => expect(join().disabled).toBe(false));
    fireEvent.click(join());
    expect(b.player.joins).toEqual([{ code: "", name: "Ola", server: "wss://192.168.1.20:7788" }]);
  });

  it("the port follows right after the address, as in Local server's field", async () => {
    open(LAN);
    expect((await screen.findByLabelText("Server address")).style.width).toMatch(/^calc\(12ch \+ /);
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.fld-mask \.fld-host\{flex:0 1 auto/);
  });

  it("Use default is off on the default and puts it back", async () => {
    open(LAN);
    const revert = await screen.findByRole("button", { name: "Use default" }) as HTMLButtonElement;
    expect(revert.disabled).toBe(true);
    type("Port", "7000");
    expect(revert.disabled).toBe(false);
    fireEvent.click(revert);
    expect(value("Port")).toBe("7788");
  });

  it("the last local address is filled in, and a whole address pasted over it splits in two", async () => {
    open(SITE, { saved: "ws://192.168.0.12:6800" });
    fireEvent.click(await screen.findByRole("radio", { name: "Local" }));
    expect([value("Server address"), value("Port")]).toEqual(["192.168.0.12", "6800"]);
    type("Server address", "ws://10.0.0.5:7001");
    expect([value("Server address"), value("Port")]).toEqual(["10.0.0.5", "7001"]);
  });

  it("says what is wrong with the address in the status bar", async () => {
    open(LAN);
    await screen.findByLabelText("Port");
    type("Port", "99");
    expect(screen.getByRole("status").textContent).toContain("Use a port from 1024 to 65535.");
    expect(join().disabled).toBe(true);
    type("Port", "7000");
    type("Server address", "192.168.1.300");
    expect(screen.getByRole("status").textContent).toContain("Type the host's address, like 192.168.1.20.");
    expect(join().disabled).toBe(true);
  });

  it("a join link with a code opens on Online, with the code", async () => {
    open(SITE, { code: "KXR428" });
    expect((await screen.findByRole("radio", { name: "Online" })).getAttribute("aria-checked")).toBe("true");
    expect(value("Lobby code")).toBe("KXR428");
  });
});
