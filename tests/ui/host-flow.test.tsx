import { readFileSync } from "node:fs";
import { resolve } from "node:path";
// DUB-4 AC1-AC4, AC6, AC7: first launch, Home, hosting a party, the lobby code.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { desktop, JAKUB, playDesktop } from "./fakes/platform";
import { openSection } from "./fakes/settings";
import { hostParty, openPlay, OPEN as OPENED, startSolo } from "./fakes/play";
import { choose, optionsOf } from "./fakes/select";

const OPEN = { status: "open" as const, code: "KXR-428", joinLink: "https://dub.example.net/j/KXR-428", players: [] };

// The first-launch screen became the setup wizard (DUB-21); its tests are in setup-wizard.test.tsx.
describe("first launch (H0)", () => {
  it("is skipped once a profile exists", async () => {
    render(<App platform={desktop(JAKUB).platform} />);
    await screen.findByRole("heading", { name: "Projects" });
    expect(screen.queryByLabelText("Relay server")).toBeNull();
  });
});

describe("Home (H1)", () => {
  it("lists Play, the library and settings in the sidebar", async () => {
    render(<App platform={desktop().platform} />);
    const nav = await screen.findByRole("navigation", { name: "App" });
    for (const label of ["Play", "Projects", "Library", "Settings"]) {
      expect(nav.querySelector(`[aria-label="${label}"]`), label).toBeTruthy();
    }
  });

  it("shows an empty project list, and Play has its own tab", async () => {
    render(<App platform={desktop().platform} />);
    expect(await screen.findByText("No projects yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Play" })).toBeTruthy();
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
    await openSection("Appearance");
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(d.profile.saved).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.profile.saved.at(-1)).toEqual({ name: "Kuba", relayUrl: JAKUB.relayUrl, webUrl: JAKUB.webUrl, theme: "light", colours: { light: {}, dark: {} } }));
    await openSection("Profile");
    expect(screen.getByText(JAKUB.installId)).toBeTruthy();
  });
});

describe("hosting a party (H4, H8 since DUB-36)", () => {
  async function hosted() {
    const d = desktop();
    render(<App platform={d.platform} />);
    await hostParty(d.host, OPENED);
    expect(d.host.starts).toBe(1);
    await screen.findByText("KXR-428", { selector: "#code" });
    return d;
  }

  it("shows the code and the host in People", async () => {
    await hosted();
    expect(screen.getByText("Jakub (you)")).toBeTruthy();
    expect(screen.getByText("Party KXR-428")).toBeTruthy();
  });

  it("copies the code and the link", async () => {
    const d = await hosted();
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await screen.findByText("Code copied.");
    expect(d.clipboard.text).toBe("KXR-428");
    fireEvent.click(screen.getByRole("button", { name: "Copy browser link" }));
    await screen.findByText("Link copied.");
    expect(d.clipboard.text).toBe("https://dub.example.net/j/KXR-428");
  });

  it("lists joined players with their device", async () => {
    const d = await hosted();
    act(() => d.host.emit({ players: [
      { peer: 1, name: "Ola", device: "browser", connected: true },
      { peer: 2, name: "Sam", device: "desktop", connected: false },
    ] }));
    expect(screen.getByText("Ola")).toBeTruthy();
    // A grey device icon in place of the word since Jakub, 17 Dec 20:24: "Use grey icons for connected users (to show their devices. Show only their ip. Use similar style in lobby".
    expect(screen.getByRole("img", { name: "Browser" }).closest(".person")?.textContent).toContain("Ola");
    expect(screen.getByText("3 / 8", { selector: ".phd .count" })).toBeTruthy();
  });

  it("shows Reconnecting and then Connected in the Party panel", async () => {
    const d = await hosted();
    act(() => d.host.emit({ status: "reconnecting" }));
    expect(screen.getByRole("status", { name: "Reconnecting" })).toBeTruthy();
    act(() => d.host.emit({ status: "open" }));
    expect(screen.getByRole("status", { name: "Connected" })).toBeTruthy();
  });

  it("says on the Host card when the relay cannot be reached; Host party tries again", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "unreachable" });
    expect(await screen.findByText("Failed to reach this server. Check its address.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Host party" }));
    expect(d.host.starts).toBe(2);
  });

  it("says when the lobby closed, and Host party hosts a new one", async () => {
    const d = await hosted();
    act(() => d.host.emit({ status: "closed", code: null, joinLink: null }));
    expect(await screen.findByText("The lobby closed. Host a new party.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Host party" }));
    expect(d.host.starts).toBe(2);
  });
});

describe("Hosting waits for a button (Jakub, 16 Dec)", () => {
  it("\"make the user press a button like Generate a code and that will actually open a party\": Host party on the card", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await openPlay();
    expect(d.host.starts).toBe(0);
    expect(screen.queryByText("Lobby code")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Host party" }));
    expect(d.host.starts).toBe(1);
    act(() => d.host.emit(OPEN));
    expect(await screen.findByText("KXR-428", { selector: "#code" })).toBeTruthy();
  });

  it("\"User should be able to start solo dubbing party without hosting the party\": Singleplayer, You play every character", async () => {
    const d = playDesktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [] };
    render(<App platform={d.platform} />);
    await startSolo();
    expect(d.host.starts).toBe(0);
    expect(screen.getByText("Jakub (you)")).toBeTruthy();
    await choose(() => screen.getByLabelText("Project"), "p");
    const vela = await screen.findByText("Vela");
    expect(within(vela.closest("[data-character]") as HTMLElement).getByText("You")).toBeTruthy();
    // One start button, Start recording (Jakub, 16 Dec 22:51).
    expect(screen.getAllByRole("button", { name: "Start recording" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Dub alone" })).toBeNull();
  });
});

describe("Settings: Back (Jakub, 16 Dec)", () => {
  // The footer's back went on 21 Dec ("we have the navigation buttons"): the title bar's Back does it.
  it("\"settings tab doesnt have a back button\": Back goes where you were", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Play" }));
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Play" }).getAttribute("aria-current")).toBe("page"));
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    // With unsaved changes, Back asks first like any other way out.
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Kuba" } });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    void d;
  });
});
