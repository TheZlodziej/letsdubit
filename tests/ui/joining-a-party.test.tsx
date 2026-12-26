// DUB-129: joining a party. Findings 15, 18, 20, 128, 174 and 177, as Jakub answered on 25 Dec: "add some error message
// too like 'faile to join lobby'", "It should just clear the code if the part ends and someone presses Join another party".
import { afterEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PlayerView } from "../../client/ui/src/ports";
import { App } from "../../client/ui/src/App";
import { browserOf, forgetJoinCode, joinCodeFrom } from "../../client/ui/src/adapters/browser";
import { codeIn } from "../../client/ui/src/features/join/code";
import { browser, desktopPlayer } from "./fakes/platform";
import { card, openPlay } from "./fakes/play";

const JOINED: Partial<PlayerView> = { status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [] };
const LINK = "https://dub.example.net/j/KXR-428";
const BAD = "A lobby code is 3 letters and 3 numbers, like KXR-428. It never has I, O, 0 or 1.";
const field = () => screen.getByLabelText("Lobby code") as HTMLInputElement;
const join = () => screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement;
const footer = () => document.querySelector(".footer-status")!.textContent;
const type = (value: string) => fireEvent.change(field(), { target: { value } });
afterEach(() => history.replaceState(null, "", "/"));

describe("A blocked microphone (15)", () => {
  it("in the browser, says how to allow it", async () => {
    const b = browser("KXR-428", "Ola");
    b.mic.state = "blocked";
    render(<App platform={b.platform} />);
    expect((await screen.findByRole("alert")).textContent).toBe("Let's dub it! needs your microphone to record your lines. Press the icon next to the address, allow it, then press Try again.");
  });

  // Safari has the setting one step further, and Firefox keeps a block until it's removed (their own help pages).
  it.each([
    ["safari", "Press Try again and allow it. If Safari doesn't ask, press the icon next to the address, then Website Settings, and allow Microphone."],
    ["firefox", "Press the icon next to the address, remove the block on the microphone, then press Try again."],
  ] as const)("in %s, says it as it is there", async (name, how) => {
    const b = browser("KXR-428", "Ola");
    Object.assign(b.mic, { state: "blocked", browser: name });
    render(<App platform={b.platform} />);
    expect((await screen.findByRole("alert")).textContent).toBe(`Let's dub it! needs your microphone to record your lines. ${how}`);
  });

  it.each([
    ["safari", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"],
    ["safari", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"],
    ["firefox", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0"],
    ["other", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36"],
    ["other", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1"],
    ["other", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"],
  ] as const)("knows %s", (name, agent) => expect(browserOf(agent)).toBe(name));

  it("in the desktop app, which has no address, doesn't", async () => {
    const d = desktopPlayer();
    d.mic.state = "blocked";
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit(JOINED));
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    expect((await screen.findByText(/needs your microphone/)).textContent).not.toContain("address");
  });
});

describe("The browser's Back in the lobby (20)", () => {
  it("stays in the lobby, and the window's Back is off", async () => {
    const b = browser("KXR-428", "Ola");
    render(<App platform={b.platform} />);
    await screen.findByLabelText("Lobby code");
    act(() => b.player.emit(JOINED));
    await screen.findByRole("complementary", { name: "Party" });
    expect(screen.queryByRole("button", { name: /^Back/ })?.hasAttribute("disabled") ?? true).toBe(true);
    const left: unknown[] = [];
    const seen = (e: PopStateEvent) => left.push(e.state);
    addEventListener("popstate", seen);
    act(() => history.back());
    await waitFor(() => expect(left.length).toBeGreaterThan(0));
    removeEventListener("popstate", seen);
    expect(screen.queryByRole("heading", { name: "Join a party" })).toBeNull();
    expect(screen.getByRole("complementary", { name: "Party" })).toBeTruthy();
  });

  it("after leaving, Back doesn't go to the lobby that is gone, nor Forward to the join form from a new one (DUB-162)", async () => {
    const b = browser("KXR-428", "Ola");
    render(<App platform={b.platform} />);
    await screen.findByLabelText("Lobby code");
    act(() => b.player.emit(JOINED));
    fireEvent.click(await screen.findByRole("button", { name: "Leave party" }));
    act(() => b.player.emit({ status: "idle" }));
    await screen.findByLabelText("Lobby code");
    const off = (name: string) => (screen.getByRole("button", { name }) as HTMLButtonElement).disabled;
    await waitFor(() => expect(off("Back")).toBe(true));
    const pops: unknown[] = [];
    const seen = () => pops.push(1);
    addEventListener("popstate", seen);
    // The mouse's button lands on the lobby, then history comes back.
    act(() => history.back());
    await waitFor(() => expect(pops.length).toBe(2));
    removeEventListener("popstate", seen);
    expect((history.state as { view: string }).view).toBe("join");
    expect(screen.getByLabelText("Lobby code")).toBeTruthy();
    act(() => b.player.emit(JOINED));
    await screen.findByRole("complementary", { name: "Party" });
    expect([off("Back"), off("Forward")]).toEqual([true, true]);
  });
});

describe("A broken join link (128)", () => {
  it("is read as it came", () => {
    expect(joinCodeFrom("/j/KXR%E9428")).toBe("KXR%E9428");
    expect(joinCodeFrom("/j/KXR%2D428")).toBe("KXR-428");
  });

  it("opens Join a party and says why it failed, until the code is changed", async () => {
    render(<App platform={browser("KXR%E9428", "Ola").platform} />);
    await waitFor(() => expect(footer()).toContain("Failed to join the lobby because the code in the link is wrong. Ask the host for it."));
    expect(field().value).toBe("KXR%E9428");
    expect(join().disabled).toBe(true);
    type("KXR-428");
    expect(footer()).not.toContain("Failed");
    await waitFor(() => expect(join().disabled).toBe(false));
  });
});

describe("Join another party (177)", () => {
  it("clears the ended party's code, from the field and the address", async () => {
    history.replaceState(null, "", "/j/KXR-428?server=local");
    const b = browser("KXR-428", "Ola");
    render(<App platform={{ ...b.platform, forgetJoinCode }} />);
    await screen.findByLabelText("Lobby code");
    act(() => b.player.emit(JOINED));
    act(() => b.player.emit({ status: "ended", ended: "lobby_closed" }));
    expect(location.pathname).toBe("/j/KXR-428");
    fireEvent.click(await screen.findByRole("button", { name: "Join another party" }));
    expect((await screen.findByLabelText("Lobby code") as HTMLInputElement).value).toBe("");
    expect(location.pathname + location.search).toBe("/?server=local");
    // The next party's code is offered again after leaving it, as before.
    act(() => b.player.emit({ ...JOINED, code: "ABC-234" }));
    fireEvent.click(await screen.findByRole("button", { name: "Leave party" }));
    expect((await screen.findByLabelText("Lobby code") as HTMLInputElement).value).toBe("ABC-234");
  });

  it("leaves a local party's address, which has no code", () => {
    history.replaceState(null, "", "/j/local");
    forgetJoinCode();
    expect(location.pathname).toBe("/j/local");
  });
});

describe("The code in what is pasted (18)", () => {
  it.each([
    [LINK, "KXR-428"], ["http://localhost:8080/j/kxr428?x=1", "KXR-428"], ["Join me: KXR-428!", "KXR-428"],
    ["https://dub-234.example.net/j/KXR-428", "KXR-428"], [" kxr 428 ", "KXR-428"],
    ["https://192.168.1.20:6767/j/local", null], ["XKXR-428", null], ["KXR-4289", null], ["the 234 of us", null], ["KXO-428", null],
  ])("%s", (text, code) => expect(codeIn(text)).toBe(code));
});

describe.each(["browser", "desktop"] as const)("Lobby code, %s (18, 174)", (where) => {
  async function open() {
    const d = where === "browser" ? browser(undefined, "Ola") : desktopPlayer();
    render(<App platform={d.platform} />);
    if (where === "desktop") { await openPlay(); fireEvent.change(card("Join a party").getByLabelText("Server"), { target: { value: "wss://dub.example.net/relay" } }); }
    await screen.findByLabelText("Lobby code");
    return d;
  }

  it("takes the code out of the invite link", async () => {
    const d = await open();
    type(LINK);
    expect(field().value).toBe("KXR-428");
    await waitFor(() => expect(join().disabled).toBe(false));
    fireEvent.click(join());
    expect(d.player.joins[0].code).toBe("KXR-428");
  });

  it("says what is wrong with a code, not while it is still being typed", async () => {
    await open();
    type("KX");
    expect(footer()).not.toContain(BAD);
    fireEvent.blur(field());
    expect(footer()).toContain(BAD);
    type("KXR");
    expect(footer()).not.toContain(BAD);
    type("KXO-428");
    expect(footer()).toContain(BAD);
    expect(field().getAttribute("aria-invalid")).toBe("true");
    type("");
    fireEvent.blur(field());
    expect(footer()).not.toContain(BAD);
  });

  it("says where a Local party's link goes", async () => {
    await open();
    type("https://192.168.1.20:6767/j/local");
    expect(footer()).toContain("This link is for a Local party. Pick Local and paste it there.");
  });

  it("says that the host removed you", async () => {
    const d = await open();
    type("KXR-428");
    await waitFor(() => expect(join().disabled).toBe(false));
    fireEvent.click(join());
    act(() => d.player.emit({ status: "refused", error: "removed" }));
    expect(footer()).toContain("The host removed you from the party.");
    await waitFor(() => expect(join().disabled).toBe(false));
  });
});
