// DUB-4 AC1-AC4, AC6, AC7: first launch, Home, hosting a party, the lobby code.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    expect(d.profile.saved).toEqual([{ name: " Jakub ", relayUrl: "ws://localhost:7777", theme: "system" }]);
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

  it("settings save as soon as a field is valid and left", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const name = await screen.findByLabelText("Name");
    fireEvent.change(name, { target: { value: "Kuba" } });
    fireEvent.blur(name);
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    await waitFor(() => expect(d.profile.saved.at(-1)).toEqual({ name: "Kuba", relayUrl: JAKUB.relayUrl, theme: "light" }));
    expect(screen.getByText(JAKUB.installId)).toBeTruthy();
  });
});

describe("hosting a party (H4)", () => {
  async function hostParty() {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    fireEvent.click(await screen.findByRole("button", { name: "Host a party" }));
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
    fireEvent.click(await screen.findByRole("button", { name: "Host a party" }));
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
