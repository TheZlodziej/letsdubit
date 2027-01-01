// DUB-5 AC1-AC7: joining from a browser or the desktop app, the player's lobby, the host's People.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { card, openPlay } from "./fakes/play";
import { App } from "../../client/ui/src/App";
import { browser, desktop, desktopPlayer, JAKUB } from "./fakes/platform";
import { choose, optionsOf } from "./fakes/select";

const JOINED = { status: "joined" as const, me: 2, hostName: "Jakub", people: [
  { peer: 1, name: "Marek", device: "desktop" as const, connected: true },
  { peer: 2, name: "Ola", device: "browser" as const, connected: true },
  { peer: 3, name: "Sam", device: "desktop" as const, connected: false },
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

  it("shows the microphone with its devices and a level", async () => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await screen.findByLabelText("Input level");
    expect(optionsOf(() => screen.getByLabelText("Microphone"))).toContain("USB headset microphone");
    act(() => b.mic.level?.(0.5, 0.5));
    expect(screen.getByLabelText("Input level").querySelectorAll(".on").length).toBe(10);
  });

  it("keeps Join off and explains when the mic is blocked", async () => {
    const b = browser("KXR-428");
    b.mic.state = "blocked";
    render(<App platform={b.platform} />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Ola" } });
    expect(await screen.findByText("Let's dub it! needs your microphone to record your lines. Press the icon next to the address, allow it, then press Try again.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    ["name_taken", "Marek is taken. Pick another name."],
    ["no_such_lobby", "There is no party with this code on this server."],
    ["lobby_full", "This party is full (8 people)."],
    ["outdated", "This server runs another version of Let's dub it! Update the app, or ask the host to."],
  ] as const)("says why when refused: %s", async (error, text) => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await joinAs(b, "Marek");
    act(() => b.player.emit({ status: "refused", error }));
    // Red, in the status bar, as on Play (Jakub, 19 Dec 22:08).
    expect(await within(document.querySelector(".footer-status") as HTMLElement).findByText(text, { selector: ".footer-error" })).toBeTruthy();
    expect(screen.getAllByText(text)).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Join a party" })).toBeTruthy();
  });
});

describe("P2 Lobby for players", () => {
  async function inLobby() {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await joinAs(b, "Ola");
    act(() => b.player.emit(JOINED));
    await screen.findByText("Waiting for Jakub to start.");
    return b;
  }

  it("lists the host, the player as you, and everyone else", async () => {
    await inLobby();
    const party = within(screen.getByRole("complementary", { name: "Party" }));
    // DUB-36: the host's row carries the Host tag; the panel names the party by its host and shows the code.
    expect(party.getByText("Jakub").closest(".person")!.textContent).toContain("Host");
    expect(party.getByText("Ola (you)")).toBeTruthy();
    expect(party.getByText("4 / 8", { selector: ".phd .count" })).toBeTruthy();
    expect(party.getByText("Jakub's party")).toBeTruthy();
    expect(party.getByText("KXR-428")).toBeTruthy();
  });

  it("shows banners while the connection or the host is away", async () => {
    const b = await inLobby();
    act(() => b.player.emit({ status: "reconnecting" }));
    expect(screen.getByText("The connection was lost. Reconnecting…")).toBeTruthy();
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
    // The lobby stays (Jakub, 22 Dec 18:37: "The party ended." screen needs redesign), without what no longer works.
    expect((await screen.findByText(text)).closest(".footer")).toBeTruthy();
    expect(screen.getByRole("main", { name: "Cast" })).toBeTruthy();
    const party = within(screen.getByRole("complementary", { name: "Party" }));
    expect(party.getByText("Ola (you)")).toBeTruthy();
    expect(party.queryByRole("textbox")).toBeNull();
    expect(party.queryByRole("button", { name: "Leave party" })).toBeNull();
    expect(party.queryByRole("img", { name: /onnected/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Join another party" }));
    expect(await screen.findByRole("heading", { name: "Join a party" })).toBeTruthy();
  });
});

describe("joining from the desktop app", () => {
  it("Join a party is one card on Play: server, code, the profile name (DUB-36)", async () => {
    const d = desktopPlayer();
    render(<App platform={d.platform} />);
    await openPlay();
    expect(screen.getByRole("navigation", { name: "App" })).toBeTruthy();
    const join = card("Join a party");
    fireEvent.change(join.getByLabelText("Lobby code"), { target: { value: "kxr428" } });
    expect((join.getByLabelText("Name") as HTMLInputElement).value).toBe("Jakub");
    await waitFor(() => expect((join.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(join.getByRole("button", { name: "Join party" }));
    await waitFor(() => expect(d.player.joins).toEqual([{ code: "KXR-428", name: "Jakub", server: JAKUB.relayUrl }]));
    act(() => d.player.emit(JOINED));
    expect(await screen.findByText("Waiting for Jakub to start.")).toBeTruthy();
    expect(within(screen.getByRole("complementary", { name: "Party" })).getByText("KXR-428")).toBeTruthy();
  });

});
