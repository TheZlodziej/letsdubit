import { readFileSync } from "node:fs";
import { resolve } from "node:path";
// DUB-4 AC1-AC4, AC6, AC7: first launch, Home, hosting a party, the lobby code.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { desktop, JAKUB } from "./fakes/platform";

const OPEN = { status: "open" as const, code: "KXR-428", joinLink: "https://dub.example.net/j/KXR-428", players: [] };

describe("first launch (H0)", () => {
  it("asks for a name and relay, then saves them and opens Home", async () => {
    const d = desktop(null);
    render(<App platform={d.platform} />);
    const name = await screen.findByLabelText("Name");
    fireEvent.change(name, { target: { value: " Jakub " } });
    fireEvent.change(screen.getByLabelText("Relay server"), { target: { value: "ws://localhost:7777" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Projects" });
    expect(d.profile.saved).toEqual([{ name: " Jakub ", relayUrl: "ws://localhost:7777", webUrl: "", theme: "system" }]);
  });

  it("keeps Continue off and says why while a field is wrong", async () => {
    render(<App platform={desktop(null).platform} />);
    const name = await screen.findByLabelText("Name");
    fireEvent.change(name, { target: { value: "J" } });
    fireEvent.change(name, { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Relay server"), { target: { value: "https://dub.example.net" } });
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Type a name")).toBeTruthy();
    expect(screen.getByText("Use an address that starts with ws:// or wss://")).toBeTruthy();
  });

  it("is skipped once a profile exists", async () => {
    render(<App platform={desktop(JAKUB).platform} />);
    await screen.findByRole("heading", { name: "Projects" });
    expect(screen.queryByLabelText("Relay server")).toBeNull();
  });
});

describe("Home (H1)", () => {
  it("lists the library and settings in the sidebar", async () => {
    render(<App platform={desktop().platform} />);
    const nav = await screen.findByRole("navigation", { name: "App" });
    for (const label of ["Projects", "Dubbed videos", "Host a party", "Join a party", "Settings"]) {
      expect(nav.querySelector(`[aria-label="${label}"]`), label).toBeTruthy();
    }
  });

  it("shows an empty project list, and Host a party has its own tab", async () => {
    render(<App platform={desktop().platform} />);
    expect(await screen.findByText("No projects yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Host a party" })).toBeNull();
    expect(screen.getByRole("link", { name: "Host a party" })).toBeTruthy();
  });

  it("window controls reach the window", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Minimise" }));
    fireEvent.click(screen.getByRole("button", { name: "Maximise" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(d.window.calls).toEqual(["minimise", "toggleMaximise", "close"]);
  });

  it("settings save when you press Save", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const name = await screen.findByLabelText("Name");
    fireEvent.change(name, { target: { value: "Kuba" } });
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(d.profile.saved).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.profile.saved.at(-1)).toEqual({ name: "Kuba", relayUrl: JAKUB.relayUrl, webUrl: JAKUB.webUrl, theme: "light" }));
    expect(screen.getByText(JAKUB.installId)).toBeTruthy();
  });
});

describe("hosting a party (H4)", () => {
  async function hostParty() {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    fireEvent.click(await screen.findByRole("button", { name: "Generate a code" }));
    expect(d.host.starts).toBe(1);
    act(() => d.host.emit(OPEN));
    await screen.findByText("KXR-428", { selector: "#code" });
    return d;
  }

  it("shows the code and the host in People", async () => {
    await hostParty();
    expect(screen.getByText("Jakub (you, host)")).toBeTruthy();
    expect(screen.getByText("Party KXR-428")).toBeTruthy();
  });

  it("copies the code and the link", async () => {
    const d = await hostParty();
    fireEvent.click(screen.getByRole("button", { name: "Copy lobby code" }));
    await screen.findByText("Code copied");
    expect(d.clipboard.text).toBe("KXR-428");
    fireEvent.click(screen.getByRole("button", { name: "Copy browser link" }));
    await screen.findByText("Link copied");
    expect(d.clipboard.text).toBe("https://dub.example.net/j/KXR-428");
  });

  it("lists joined players with their device", async () => {
    const d = await hostParty();
    act(() => d.host.emit({ players: [
      { peer: 1, name: "Ola", device: "browser", connected: true, micReady: false },
      { peer: 2, name: "Sam", device: "desktop", connected: false, micReady: false },
    ] }));
    expect(screen.getByText("Ola")).toBeTruthy();
    expect(screen.getByText("Browser")).toBeTruthy();
    expect(screen.getByText("3", { selector: ".phd .lbl" })).toBeTruthy();
  });

  it("shows Reconnecting and then Connected in the sidebar", async () => {
    const d = await hostParty();
    act(() => d.host.emit({ status: "reconnecting" }));
    expect(screen.getByRole("status", { name: "Reconnecting" })).toBeTruthy();
    act(() => d.host.emit({ status: "open" }));
    expect(screen.getByRole("status", { name: "Connected" })).toBeTruthy();
  });

  it("says when the relay cannot be reached and offers Try again", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    fireEvent.click(await screen.findByRole("button", { name: "Generate a code" }));
    act(() => d.host.emit({ status: "unreachable" }));
    expect(await screen.findByText(`Can't reach the relay at ${JAKUB.relayUrl}. Check the address in Settings.`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(d.host.starts).toBe(2);
  });

  it("says when the lobby closed and offers to host a new one", async () => {
    const d = await hostParty();
    act(() => d.host.emit({ status: "closed", code: null, joinLink: null }));
    expect(await screen.findByText("This lobby closed.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Host a new party" }));
    expect(d.host.starts).toBe(2);
  });
});

describe("Hosting waits for a code (Jakub, 16 Dec)", () => {
  it("\"make the user press a button like Generate a code and that will actually open a party\"; the relay is still pinged for the status", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    expect(d.host.starts).toBe(0);
    expect(screen.queryByText("Lobby code")).toBeNull();
    // Not hosting: the sidebar shows what the relay's pings say.
    expect(d.relay.watching.length).toBeGreaterThan(0);
    act(() => d.relay.on!("online"));
    expect(screen.getByText("Connected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Generate a code" }));
    expect(d.host.starts).toBe(1);
    act(() => d.host.emit(OPEN));
    expect(await screen.findByText("KXR-428", { selector: "#code" })).toBeTruthy();
  });

  it("\"User should be able to start solo dubbing party without hosting the party\": with nobody else, You play every character", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [] };
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    expect(d.host.starts).toBe(0);
    expect(screen.getByText("Jakub (you)")).toBeTruthy();
    await screen.findByRole("option", { name: "Pilot" });
    fireEvent.change(screen.getByLabelText("Project"), { target: { value: "p" } });
    const vela = await screen.findByText("Vela");
    expect(within(vela.closest("[data-character]") as HTMLElement).getByText("You")).toBeTruthy();
    // Others can still be invited.
    fireEvent.click(screen.getByRole("button", { name: "Generate a code" }));
    expect(d.host.starts).toBe(1);
  });
});

describe("Lobby buttons (Jakub, 16 Dec morning)", () => {
  it("\"The generate a code should be a standalone button (stretched to full width), dub alone should be the same button as Start recording, but it changes label\"", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [] };
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    const side = screen.getByRole("complementary", { name: "Lobby" });
    const gen = within(side).getByRole("button", { name: "Generate a code" });
    // Alone in its row: the only button in the code panel.
    expect(gen.parentElement!.querySelectorAll("button")).toHaveLength(1);
    expect(gen.classList.contains("code-make")).toBe(true);
    // Nobody else: the start button says Dub alone; there's no second Dub alone button.
    expect(screen.getAllByRole("button", { name: "Dub alone" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Start recording" })).toBeNull();
    // Someone joins: it says Start recording.
    fireEvent.click(gen);
    act(() => d.host.emit({ ...OPEN, players: [{ peer: 2, name: "Ola", device: "browser", connected: true, micReady: true }] }));
    expect(await screen.findByRole("button", { name: "Start recording" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Dub alone" })).toBeNull();
  });

  it("the stylesheet stretches Generate a code to the full width", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.code-make\{[^}]*width:100%/);
  });
});

describe("Settings: Back (Jakub, 16 Dec)", () => {
  it("\"settings tab doesnt have a back button\": Back goes where you were", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Join a party" }));
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(await screen.findByRole("button", { name: "Join a party" }));
    expect(screen.getByRole("link", { name: "Join a party" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    // With unsaved changes, Back asks first like any other way out.
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Kuba" } });
    fireEvent.click(screen.getByRole("button", { name: "Join a party" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    void d;
  });
});
