// DUB-201. Jakub, 31 Dec: "when someone joins through link an has the app can we make him open the app?"
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AppOpener, PlayerView } from "../../client/ui/src/ports";
import { App } from "../../client/ui/src/App";
import { appOpener } from "../../client/ui/src/adapters/browser";
import { partyLink, readPartyLink } from "../../client/ui/src/features/join/partyLink";
import { browser, desktopJoiner } from "./fakes/platform";
import { card, hostParty } from "./fakes/play";
import { onPhone } from "./fakes/phone";

const ONLINE = "wss://play.example.net/relay";
const HOME = "wss://192.168.1.20:6767";
const JOINED: Partial<PlayerView> = { status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [] };
const footer = () => document.querySelector(".footer-status")!.textContent;

describe("the link to the app", () => {
  it.each([
    [{ code: "KXR-428", server: ONLINE }, "letsdubit://join/KXR-428?server=wss%3A%2F%2Fplay.example.net%2Frelay"],
    [{ code: null, server: HOME }, "letsdubit://join/local?server=wss%3A%2F%2F192.168.1.20%3A6767"],
  ])("is read as it was written", (party, link) => {
    expect(partyLink(party)).toBe(link);
    expect(readPartyLink(link)).toEqual(party);
  });
  it.each(["letsdubit://join/KXR-428", "letsdubit://join/KXO-428?server=wss%3A%2F%2Fa.b", "letsdubit://join/KXR-428?server=https%3A%2F%2Fa.b",
    "letsdubit://delete/KXR-428?server=wss%3A%2F%2Fa.b", "letsdubit://join/%E9?server=wss%3A%2F%2Fa.b", "https://a.b/j/KXR-428", ""])("ignores %s", (text) => expect(readPartyLink(text)).toBeNull());
});

describe("which browsers open it by themselves", () => {
  const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
  const SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
  const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0";
  const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
  it("Chrome, Edge and Firefox, when the link was just opened", () => {
    expect(appOpener(WINDOWS, 0, "navigate")?.byItself).toBe(true);
    expect(appOpener(FIREFOX, 0, "navigate")?.byItself).toBe(true);
    expect(appOpener(WINDOWS, 0, "reload")?.byItself).toBe(false);
    expect(appOpener(WINDOWS, 0, "back_forward")?.byItself).toBe(false);
  });
  it("not Safari, which shows an error without the app", () => expect(appOpener(SAFARI, 0, "navigate")?.byItself).toBe(false));
  it("a touch screen on a Windows computer is still a computer", () => expect(appOpener(WINDOWS, 10, "navigate")).toBeDefined());
  it("phones and tablets have no app", () => {
    for (const phone of [ANDROID, IPHONE]) expect(appOpener(phone, 5, "navigate")).toBeUndefined();
    expect(appOpener(SAFARI, 5, "navigate"), "an iPad says it's a Mac").toBeUndefined();
  });
});

describe("the page of a party link", () => {
  const page = (code: string | undefined, app: Partial<AppOpener> = {}, more = {}) => {
    const opened: string[] = [];
    const b = browser(code, "Ola");
    render(<App platform={{ ...b.platform, relayUrl: ONLINE, app: { byItself: true, open: (l) => opened.push(l), ...app }, ...more }} />);
    return { ...b, opened };
  };
  const button = () => screen.queryByRole("button", { name: "Open in the app" });

  it("opens the app once, and still joins here", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const b = page("KXR-428");
    await waitFor(() => expect(b.opened).toEqual(["letsdubit://join/KXR-428?server=wss%3A%2F%2Fplay.example.net%2Frelay"]));
    // The microphone waits for the browser's question about the app (DUB-216).
    const join = screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement;
    await waitFor(() => expect(join.disabled).toBe(false), { timeout: 3000 });
    fireEvent.click(join);
    act(() => b.player.emit(JOINED));
    act(() => b.player.emit({ status: "idle" }));
    expect(b.opened).toHaveLength(1);
    expect(b.player.joins).toHaveLength(1);
  });
  it("opens it with the button, and says what to do if nothing happens", async () => {
    const b = page("KXR-428", { byItself: false });
    await screen.findByLabelText("Lobby code");
    expect(b.opened).toEqual([]);
    expect(footer()).not.toContain("app");
    fireEvent.click(button()!);
    expect(b.opened).toHaveLength(1);
    expect(footer()).toContain("If the app doesn't open, join here.");
  });
  it("a Local party's link names its server", async () => {
    const b = page(undefined, {}, { relayUrl: HOME, localServer: HOME });
    await waitFor(() => expect(b.opened).toEqual(["letsdubit://join/local?server=wss%3A%2F%2F192.168.1.20%3A6767"]));
  });
  it("without a party, with a wrong code or without the app, there is nothing to open", async () => {
    expect(page(undefined).opened).toEqual([]);
    expect(button()).toBeNull();
    document.body.innerHTML = "";
    expect(page("KXO-428").opened).toEqual([]);
    expect(button()).toBeNull();
    document.body.innerHTML = "";
    page("KXR-428", {}, { app: undefined });
    expect(button()).toBeNull();
  });
  it("a narrow window on a computer has the button too", async () => {
    onPhone();
    page("KXR-428");
    await screen.findByLabelText("Lobby code");
    expect(button()).toBeTruthy();
  });
});

describe("the app opened by a link", () => {
  const app = (o: Parameters<typeof desktopJoiner>[0] = { online: "wss://other.example.net/relay" }) => {
    const d = desktopJoiner(o);
    let hear: (link: string) => void = () => {};
    render(<App platform={{ ...d.platform, partyLinks: { onOpened: (l) => { hear = l; return () => {}; } } }} />);
    return { ...d, open: (link: string) => act(() => hear(link)) };
  };
  const value = (label: string) => (card("Join a party").getByLabelText(label) as HTMLInputElement).value;

  it("fills in Join a party, and joins only when Join party is pressed", async () => {
    const d = app();
    await screen.findByRole("link", { name: "Play" });
    d.open(partyLink({ code: "KXR-428", server: ONLINE }));
    await screen.findByRole("heading", { name: "Play" });
    expect([value("Server"), value("Lobby code"), value("Name")]).toEqual([ONLINE, "KXR-428", "Jakub"]);
    expect(d.player.joins).toEqual([]);
    fireEvent.click(card("Join a party").getByRole("button", { name: "Join party" }));
    expect(d.player.joins).toEqual([{ code: "KXR-428", name: "Jakub", server: ONLINE }]);
    // Why it failed is still said.
    act(() => d.player.emit({ status: "refused", error: "no_such_lobby" }));
    expect(footer()).not.toBe("");
    expect(value("Lobby code")).toBe("KXR-428");
  });
  it("fills in a Local party's address, over what was typed", async () => {
    const d = app();
    await screen.findByRole("link", { name: "Play" });
    d.open(partyLink({ code: "KXR-428", server: ONLINE }));
    await screen.findByRole("heading", { name: "Play" });
    d.open(partyLink({ code: null, server: HOME }));
    expect(value("Server address")).toBe("192.168.1.20:6767");
  });
  it("waits for the first-launch wizard", async () => {
    const d = desktopJoiner({ online: ONLINE });
    const first = { ...d.platform, profile: { load: async () => null, save: d.profile.save.bind(d.profile), newId: async () => "x" } };
    render(<App platform={{ ...first, partyLinks: { onOpened: (l: (link: string) => void) => { l(partyLink({ code: "KXR-428", server: ONLINE })); return () => {}; } } } as never} />);
    await waitFor(() => expect(document.querySelector("main, .app")).toBeTruthy());
    expect(screen.queryByRole("heading", { name: "Play" })).toBeNull();
  });
  it("doesn't take you out of a party", async () => {
    const d = app();
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit(JOINED));
    d.open(partyLink({ code: "PSG-426", server: ONLINE }));
    expect(await screen.findByText("You're already in a party. Leave it, then open the link again.")).toBeTruthy();
    expect(d.player.leaves).toBe(0);
  });
  it("shows the lobby of the party you're in", async () => {
    const d = app();
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit(JOINED));
    d.open(partyLink({ code: "KXR-428", server: ONLINE }));
    expect(await screen.findByRole("complementary", { name: "Party" })).toBeTruthy();
    expect(screen.queryByText(/already in a party/)).toBeNull();
  });
  it("doesn't close the lobby you host", async () => {
    const d = app({ online: ONLINE });
    await hostParty(d.host);
    d.open(partyLink({ code: "PSG-426", server: ONLINE }));
    expect(await screen.findByText("You're already in a party. Leave it, then open the link again.")).toBeTruthy();
  });
  it("ignores a link it can't read", async () => {
    const d = app();
    await screen.findByRole("link", { name: "Play" });
    d.open("letsdubit://join/what");
    expect(screen.queryByRole("heading", { name: "Play" })).toBeNull();
  });
});
