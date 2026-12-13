// DUB-5 AC1-AC7: joining from a browser or the desktop app, the player's lobby, the host's People.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browser, desktop, desktopPlayer } from "./fakes/platform";

const JOINED = { status: "joined" as const, me: 2, hostName: "Jakub", people: [
  { peer: 1, name: "Marek", device: "desktop" as const, connected: true, micReady: true },
  { peer: 2, name: "Ola", device: "browser" as const, connected: true, micReady: true },
  { peer: 3, name: "Sam", device: "desktop" as const, connected: false, micReady: false },
] };

async function joinAs(b: ReturnType<typeof browser>, name: string) {
  const field = await screen.findByLabelText("Name");
  fireEvent.change(field, { target: { value: name } });
  await waitFor(() => expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Join party" }));
  await waitFor(() => expect(b.player.joins.length).toBe(1));
}

describe("P1 Join in the browser", () => {
  it("fills the code from the join link and the name from last time", async () => {
    render(<App platform={browser("KXR-428", "Ola").platform} />);
    expect(((await screen.findByLabelText("Lobby code")) as HTMLInputElement).value).toBe("KXR-428");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Ola");
    expect(screen.getByRole("heading", { name: "Join a party" })).toBeTruthy();
  });

  it("joins with the code and name, and remembers the name", async () => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await joinAs(b, "Ola");
    expect(b.player.joins).toEqual([{ code: "KXR-428", name: "Ola" }]);
    expect(b.names.name).toBe("Ola");
  });

  it("shows the microphone with its devices and a level, and tells the host when it works", async () => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    expect(await screen.findByText("Allowed")).toBeTruthy();
    expect(screen.getByRole("option", { name: "USB headset microphone" })).toBeTruthy();
    act(() => b.mic.level?.(0.5));
    expect(screen.getByLabelText("Input level").querySelectorAll(".on").length).toBe(10);
    expect(b.player.mic.at(-1)).toBe(true);
  });

  it("keeps Join off and explains when the mic is blocked", async () => {
    const b = browser("KXR-428");
    b.mic.state = "blocked";
    render(<App platform={b.platform} />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Ola" } });
    expect(await screen.findByText(/Allow the microphone for this site/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    ["name_taken", "Marek is already in this lobby"],
    ["no_such_lobby", "No party with this code"],
    ["lobby_full", "This party is full (8 people)"],
    ["outdated", "Update DubParty to join this party."],
  ] as const)("says why when refused: %s", async (error, text) => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await joinAs(b, "Marek");
    act(() => b.player.emit({ status: "refused", error }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Join a party" })).toBeTruthy();
  });
});

describe("P2 Lobby for players", () => {
  async function inLobby() {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await joinAs(b, "Ola");
    act(() => b.player.emit(JOINED));
    await screen.findByText("Waiting for Jakub to start");
    return b;
  }

  it("lists the host, the player as you, and everyone else", async () => {
    await inLobby();
    expect(screen.getByText("Jakub (host)")).toBeTruthy();
    expect(screen.getByText("Ola (you)")).toBeTruthy();
    expect(screen.getByText("Disconnected")).toBeTruthy();
    expect(screen.getByText("4", { selector: ".phd .lbl" })).toBeTruthy();
    expect(screen.getByText("Party KXR-428")).toBeTruthy();
  });

  it("shows banners while the connection or the host is away", async () => {
    const b = await inLobby();
    act(() => b.player.emit({ status: "reconnecting" }));
    expect(screen.getByText("Connection lost. Reconnecting…")).toBeTruthy();
    act(() => b.player.emit({ status: "joined", hostAway: true }));
    expect(screen.getByText("Jakub lost connection. Waiting for them to come back.")).toBeTruthy();
    act(() => b.player.emit({ hostAway: false }));
    expect(screen.queryByText(/lost connection/)).toBeNull();
  });

  it.each([
    ["lobby_closed", "The party ended."],
    ["kicked", "The host removed you from the party."],
  ] as const)("ends with a way back to Join: %s", async (ended, text) => {
    const b = await inLobby();
    act(() => b.player.emit({ status: "ended", ended }));
    expect(await screen.findByText(text)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Join another party" }));
    expect(await screen.findByRole("heading", { name: "Join a party" })).toBeTruthy();
  });
});

describe("joining from the desktop app", () => {
  it("Home, Join a party, then P1 with the code and the profile name", async () => {
    const d = desktopPlayer();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Join a party" }));
    fireEvent.change(await screen.findByLabelText("Lobby code"), { target: { value: "kxr428" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    expect(((await screen.findByLabelText("Name")) as HTMLInputElement).value).toBe("Jakub");
    expect((screen.getByLabelText("Lobby code") as HTMLInputElement).value).toBe("KXR-428");
    await waitFor(() => expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    await waitFor(() => expect(d.player.joins).toEqual([{ code: "KXR-428", name: "Jakub" }]));
    act(() => d.player.emit(JOINED));
    expect(await screen.findByText("Waiting for Jakub to start")).toBeTruthy();
    expect(screen.getByText("Lobby KXR-428")).toBeTruthy();
  });
});

describe("H4 People from real players", () => {
  it("shows Mic ready for players whose mic works", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Host a party" }));
    act(() => d.host.emit({ status: "open", code: "KXR-428", joinLink: "x", players: [
      { peer: 1, name: "Ola", device: "browser", connected: true, micReady: true },
      { peer: 2, name: "Marek", device: "desktop", connected: true, micReady: false },
    ] }));
    expect(await screen.findByText("Mic ready")).toBeTruthy();
    expect(screen.getByText("Marek").parentElement!.textContent).toContain("Connected");
  });
});
