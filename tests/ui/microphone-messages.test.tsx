// DUB-221 (U34 to U36, U40, U44, accepted by Jakub on 2 Jan): what is wrong with the microphone, and what to do.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browserMic, isInsideApp } from "../../client/ui/src/adapters/browser";
import type { Browser, ClipFile, MicState, PlayerView } from "../../client/ui/src/ports";
import { browser } from "./fakes/platform";
import { onPhone } from "./fakes/phone";

const clip = (id: string, startMs: number): ClipFile => ({ line: { id, character: "Vela", startMs, endMs: startMs + 2_000, text: `Line ${id}` }, url: `blob:${id}`, leadMs: 3_000 });
const LOBBY: Partial<PlayerView> = {
  status: "joined", me: 2, name: "Sam", code: "KXR-428", hostName: "Ola", project: "Pilot", clips: [{ character: "Vela", count: 2 }],
  roles: [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Sam", kept: 0, takes: 0 }],
  people: [{ peer: 2, name: "Sam", device: "browser", connected: true }],
};
type Fakes = ReturnType<typeof browser>;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const message = (text: string) => [...document.querySelectorAll<HTMLElement>(".ph-msg")].find((m) => m.textContent!.includes(text));
const shows = (text: string) => waitFor(() => expect(message(text)).toBeTruthy());

beforeEach(() => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, ""); });

async function lobby(set?: (b: Fakes) => void) {
  const b = browser("KXR-428", "Sam");
  b.player.clipFiles = [clip("1", 5_000), clip("2", 9_000)];
  set?.(b);
  render(<App platform={b.platform} />);
  await act(async () => b.player.emit(LOBBY));
  return b;
}
async function record(set?: (b: Fakes) => void) {
  const b = await lobby(set);
  await act(async () => b.player.emit({ recording: true, game: 1 }));
  press("Record your lines");
  await waitFor(() => expect(document.querySelector("video")).toBeTruthy());
  return b;
}
/** Never answers, as a browser whose question is open. */
const silentBrowser = (b: Fakes) => { b.mic.open = () => new Promise<MicState>(() => {}); };

describe("a blocked microphone (U35)", () => {
  it.each([
    ["other", "Allow it from the icon next to the address."],
    ["safari", "Allow it in Website Settings, from the icon next to the address."],
    ["firefox", "Remove the block from the icon next to the address."],
  ] as [Browser, string][])("on a phone says how to allow it in %s, in the lobby and in Record", async (name, how) => {
    onPhone();
    const b = await lobby((x) => { x.mic.state = "blocked"; x.mic.browser = name; });
    await shows(`The microphone is blocked. ${how}`);
    await act(async () => b.player.emit({ recording: true, game: 1 }));
    press("Record your lines");
    await shows(`The microphone is blocked. ${how}`);
  });

  it("closed, it comes back with a press on Record, which asks again", async () => {
    onPhone();
    const b = await record((x) => { x.mic.state = "blocked"; });
    await shows("The microphone is blocked.");
    fireEvent.click(within(message("The microphone is blocked.")!).getByRole("button", { name: "Dismiss" }));
    expect(message("The microphone is blocked.")).toBeUndefined();
    const before = b.mic.opened.length;
    await act(async () => press("Record"));
    expect(b.mic.opened.length).toBe(before + 1);
    await shows("The microphone is blocked.");
    expect(b.mic.recording).toBe(false);
  });

  it("on a computer How to allow it opens a small window, whose Try again asks again", async () => {
    const b = await record((x) => { x.mic.state = "blocked"; x.mic.browser = "firefox"; });
    fireEvent.click(await screen.findByRole("button", { name: "How to allow it" }));
    const dialog = screen.getByRole("dialog", { name: "Allow the microphone" });
    expect(dialog.textContent).toContain("Press the icon next to the address, remove the block on the microphone, then press Try again.");
    b.mic.state = "allowed";
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Try again" })); });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(button(/^Record/).disabled).toBe(false));
  });
});

describe("while the browser asks (U36)", () => {
  it("a phone says so, in the lobby and in Record, and Record waits", async () => {
    onPhone();
    const b = await lobby(silentBrowser);
    await shows("Asking for your microphone… Allow it in the browser's question.");
    await act(async () => b.player.emit({ recording: true, game: 1 }));
    press("Record your lines");
    await shows("Asking for your microphone…");
    expect(button("Record").disabled).toBe(true);
  });

  it("a browser that answers at once isn't mentioned", async () => {
    onPhone();
    await record();
    expect(message("Asking for your microphone…")).toBeUndefined();
  });

  it.each(["phone", "computer"])("Not now goes back to the microphone used before (%s)", async (on) => {
    if (on === "phone") onPhone();
    const b = await record((x) => { x.micChoice.id = "built-in"; });
    const open = b.mic.open.bind(b.mic);
    b.mic.open = async (id, level) => ((await open(id, level)), id === "usb" ? "blocked" : "allowed");
    if (on === "phone") press("More");
    const field = () => screen.getByRole("combobox", { name: "Microphone" });
    await waitFor(() => expect((field() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(field());
    await act(async () => { fireEvent.click(screen.getByRole("option", { name: "USB headset microphone" })); });
    await waitFor(() => expect(field().textContent).toBe("Built-in microphone"));
    expect(b.micChoice.id).toBe("built-in");
    expect(screen.queryByText(/microphone is blocked/)).toBeNull();
  });

  it("a phone asks for each microphone that is picked, though the page was let use another one", async () => {
    const asked = vi.fn(async () => ({ getTracks: () => [{ stop() {} }], getAudioTracks: () => [] }));
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia: asked, enumerateDevices: async () => [], addEventListener() {}, removeEventListener() {} } }));
    const mic = browserMic("other");
    mic.onlyInUse(true);
    await mic.open(null, () => {});
    await mic.open(null, () => {});
    expect(asked).toHaveBeenCalledTimes(1);
    await mic.open("usb", () => {});
    expect(asked).toHaveBeenCalledTimes(2);
  });
});

describe("a browser that can't record (U40)", () => {
  it("says what to open instead, and Copy link copies the party's link", async () => {
    onPhone();
    const b = await lobby((x) => { x.mic.state = "unsupported"; x.platform.page = { protocol: "https:", hostname: "play.letsdubit.pl", port: "" }; });
    await shows("This browser can't record. Open the link in Safari or Chrome.");
    await act(async () => press("Copy link"));
    expect(await b.platform.clipboard.read!()).toBe("https://play.letsdubit.pl/j/KXR-428");
    await shows("Link copied.");
  });

  it("is one without a microphone for pages; in the desktop app there is none to open instead", async () => {
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { mediaDevices: undefined }));
    expect(await browserMic("other").open(null, () => {})).toBe("unsupported");
    expect(await browserMic().open(null, () => {})).toBe("missing");
  });

  it.each([
    [true, "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/480.0.0.0]"],
    [true, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/480.0]"],
    [false, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"],
    [false, "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"],
  ])("inside another app: %s", (inside, agent) => expect(isInsideApp(agent)).toBe(inside));
});

describe("a picked microphone that isn't connected (U44)", () => {
  it("says that the default one is used, until it's back", async () => {
    onPhone();
    const b = await record((x) => { x.micChoice.id = "airpods"; x.micChoice.called = "AirPods Pro"; });
    await shows("“AirPods Pro” isn't connected, so the default microphone is used.");
    await act(async () => b.mic.plug([...b.mic.list, { id: "airpods", label: "AirPods Pro" }]));
    expect(message("AirPods Pro")).toBeUndefined();
    await act(async () => b.mic.plug(b.mic.list.slice(0, 2)));
    await shows("“AirPods Pro” isn't connected");
  });

  it("goes when another one is picked, and its name is remembered with the pick", async () => {
    onPhone();
    const b = await record((x) => { x.micChoice.id = "airpods"; });
    await shows("The microphone you picked isn't connected, so the default one is used.");
    press("More");
    fireEvent.click(screen.getByRole("combobox", { name: "Microphone" }));
    await act(async () => { fireEvent.click(screen.getByRole("option", { name: "USB headset microphone" })); });
    expect(document.querySelector(".ph-msg")).toBeNull();
    expect([b.micChoice.id, b.micChoice.called]).toEqual(["usb", "USB headset microphone"]);
  });
});

describe("a take without sound (U34)", () => {
  async function take(b: Fakes, loud: number) {
    b.mic.loud = loud;
    await waitFor(() => expect(button("Record").disabled).toBe(false));
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
    press("Record");
    video.currentTime = 3.1;
    await waitFor(() => expect(b.mic.recording).toBe(true));
    await act(async () => press("Stop"));
    await waitFor(() => expect(button("Retake")).toBeTruthy());
  }
  it("says so on Record right after it, until it's recorded again", async () => {
    onPhone();
    const b = await record();
    await take(b, 0.001);
    await shows("This take has no sound. Is your microphone muted?");
    await new Promise((r) => setTimeout(r, 620));
    await act(async () => press("Retake"));
    expect(message("This take has no sound.")).toBeUndefined();
    await new Promise((r) => setTimeout(r, 620));
    await take(b, 0.2);
    expect(message("This take has no sound.")).toBeUndefined();
  });
});
