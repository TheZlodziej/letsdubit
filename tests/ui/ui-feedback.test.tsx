// DUB-15: Jakub's notes after trying DUB-5.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browser, desktopPlayer } from "./fakes/platform";
import { openSettings } from "./fakes/settings";
import { choose, optionsOf } from "./fakes/select";
import { hostParty } from "./fakes/play";

const PLAYERS = [
  { peer: 1, name: "Ola", device: "browser" as const, connected: true },
  { peer: 2, name: "Marek", device: "desktop" as const, connected: false },
];

async function hosting() {
  const d = desktopPlayer();
  render(<App platform={d.platform} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: "https://dub.example.net/j/KXR-428", players: PLAYERS });
  await screen.findByText("KXR-428", { selector: "#code" });
  return d;
}

describe("host lobby", () => {
  it("puts the lobby information in a right side panel, after the cast", async () => {
    await hosting();
    const side = screen.getByRole("complementary", { name: "Party" });
    const cast = screen.getByRole("main");
    expect(cast.compareDocumentPosition(side) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(side).getByText("KXR-428")).toBeTruthy();
    expect(within(side).getByText("Ola")).toBeTruthy();
  });

  it("shows no status words for people; the browser link is a field with Copy", async () => {
    await hosting();
    // The party's own connection shows in the panel's header (DUB-22); people rows have no status words.
    const rows = [...screen.getByRole("complementary", { name: "Party" }).querySelectorAll(".person")].map((r) => r.textContent).join(" ");
    for (const word of ["Mic ready", "Connected", "Disconnected", "Ready"]) expect(rows, word).not.toContain(word);
    expect(within(screen.getByRole("group", { name: "Browser link" })).getByRole("button", { name: "Copy browser link" })).toBeTruthy();
  });

  it("lets the host remove a player", async () => {
    const d = await hosting();
    fireEvent.click(screen.getByRole("button", { name: "Remove Ola" }));
    // Asks first (DUB-85).
    fireEvent.click(screen.getByRole("button", { name: "Remove player" }));
    expect(d.host.removed).toEqual([1]);
    expect(screen.queryByRole("button", { name: /Remove Jakub/ })).toBeNull();
  });
});

describe("player lobby", () => {
  it("has the same right panel and no status words", async () => {
    const b = browser("KXR-428", "Ola");
    render(<App platform={b.platform} />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    act(() => b.player.emit({ status: "joined", me: 1, hostName: "Jakub", people: PLAYERS }));
    const side = await screen.findByRole("complementary", { name: "Party" });
    expect(within(side).getByText("Ola (you)")).toBeTruthy();
    expect(within(side).queryByText("Mic ready")).toBeNull();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });
});

describe("Join a party in the browser", () => {
  // One card in the middle since DUB-81, as setup is.
  it("is one card, without a sidebar", async () => {
    render(<App platform={browser("KXR-428").platform} />);
    expect(await screen.findByRole("heading", { name: "Join a party" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "App" })).toBeNull();
    expect(document.querySelector(".join-card")).toBeTruthy();
  });

  it("keeps the microphone the player picked", async () => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await choose(() => screen.getByLabelText("Microphone"), "built-in");
    await waitFor(() => expect(b.mic.opened.at(-1)).toBe("built-in"));
    expect(b.micChoice.id).toBe("built-in");
  });
});

describe("Settings", () => {
  it("picks the microphone with a level preview, used later when joining", async () => {
    const d = desktopPlayer();
    render(<App platform={d.platform} />);
    await openSettings("Audio");
    await screen.findByLabelText("Microphone");
    act(() => d.mic.level?.(0.25, 0.25));
    expect(screen.getByLabelText("Input level").querySelectorAll(".on").length).toBe(15);
    await choose(() => screen.getByLabelText("Microphone"), "built-in");
    await waitFor(() => expect(d.micChoice.id).toBe("built-in"));

    // The lobby's Microphone opens it (DUB-36: no mic on the Join card).
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Jakub", me: 1, hostName: "Ola", people: [] }));
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    await waitFor(() => expect(d.mic.opened.at(-1)).toBe("built-in"));
  });
});

describe("empty states", () => {
  it("are centred and greyed out", async () => {
    render(<App platform={desktopPlayer().platform} />);
    const empty = (await screen.findByText("No projects yet")).closest(".empty") as HTMLElement;
    // jsdom does not load CSS: the .empty rule (centred, opacity) is checked in the screenshots.
    expect(empty).toBeTruthy();
  });
});
