// DUB-221 (U38, U42, U43, U45, U47, U51, U52, U54, accepted by Jakub on 2 Jan): the phone's and the browser's screens.
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { ClipFile, MicState, PlayerView } from "../../client/ui/src/ports";
import { startPage, startWords } from "../../client/ui/yaml";
import { browser } from "./fakes/platform";
import { onPhone } from "./fakes/phone";

const clip = (id: string, startMs: number): ClipFile => ({ line: { id, character: "Vela", startMs, endMs: startMs + 2_000, text: `Line ${id}` }, url: `blob:${id}`, leadMs: 3_000 });
const LOBBY: Partial<PlayerView> = {
  status: "joined", me: 2, name: "Sam", code: "KXR-428", hostName: "Ola", project: "Pilot", clips: [{ character: "Vela", count: 2 }],
  roles: [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Sam", kept: 2, takes: 3 }, { name: "Bolt", colour: "#22C55E", lines: 1, playedBy: null, kept: 0, takes: 0 }],
  people: [{ peer: 2, name: "Sam", device: "browser", connected: true }],
};
const phoneCss = readFileSync("client/ui/src/components/phone/phone.css", "utf8");
const appCss = readFileSync("client/ui/src/components/app.css", "utf8");
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, ""); });

async function lobby() {
  const b = browser("KXR-428", "Sam");
  b.player.clipFiles = [clip("1", 5_000), clip("2", 9_000)];
  render(<App platform={b.platform} />);
  await act(async () => b.player.emit(LOBBY));
  return b;
}
async function record() {
  const b = await lobby();
  await act(async () => b.player.emit({ recording: true, game: 1 }));
  press("Record your lines");
  await screen.findByLabelText("Line 1 of 2");
  return b;
}
async function result() {
  const b = await lobby();
  await act(async () => b.player.emit({ recording: true, game: 1 }));
  b.player.files = { video: "blob:v", subtitles: "blob:s", zip: { name: "Pilot.zip", size: 9e6 } };
  await act(async () => b.player.emit({ recording: false, result: { got: 100, of: 100 } }));
  return b;
}

describe("a long line (U38)", () => {
  it("scrolls with a fade where there is more, and the video gives way to it", async () => {
    onPhone();
    await record();
    expect(screen.getByText("Line 1").closest(".ph-scroll")).toBeTruthy();
    expect(phoneCss).toMatch(/\n\.ph-say\{flex:1 1 auto;min-height:92px;/);
    expect(phoneCss).toMatch(/\n\.ph-stage\{flex:0 1000 auto;min-height:clamp\(/);
    // Sideways: three rows and the top of the next one.
    expect(phoneCss).toMatch(/\n {2}\.ph-words\{max-height:91px\}/);
  });
});

describe("a party that ends while a phone is on Result", () => {
  // Found on Jakub's MacBook, 2 Jan: it was only behind the bell.
  const messages = () => [...document.querySelectorAll(".ph-msg>.grow")].map((m) => m.textContent);

  it("says so on top of the video, and the lobby doesn't repeat it", async () => {
    onPhone();
    const b = await result();
    expect(messages()).toEqual([]);
    await act(async () => b.player.emit({ status: "ended", ended: "lobby_closed" }));
    expect(screen.getByRole("heading", { name: "Result" })).toBeTruthy();
    expect(messages()).toHaveLength(1);
    expect(messages()[0]).toMatch(/party/);
    press("Back to lobby");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Result" })).toBeNull());
    expect(messages()).toEqual([]);
  });

  it("a lost connection that Result says itself isn't said twice", async () => {
    onPhone();
    const b = await result();
    await act(async () => b.player.emit({ result: { got: 40, of: 100 } }));
    await act(async () => b.player.emit({ status: "reconnecting" }));
    expect(messages()).toHaveLength(1);
  });
});

describe("Cast on Result", () => {
  it("has the player's name under the character's on a phone (U42)", async () => {
    onPhone();
    await result();
    const names = screen.getByText("Vela").parentElement!;
    expect([...names.children].map((n) => n.textContent)).toEqual(["Vela", "Sam"]);
    expect(names.nextElementSibling!.textContent).toBe("3 takes");
  });

  it("fills the room that is left in a wide window, and scrolls (U52)", async () => {
    await result();
    const list = screen.getByRole("list", { name: "Cast" });
    expect(list.closest("[data-fill]")).toBeTruthy();
    expect([...within(list).getByText("Bolt").parentElement!.children].map((n) => n.textContent)).toEqual(["Bolt", "Original voice"]);
    expect(appCss).toMatch(/\.export-side>\.part-cast\[data-fill\]\{flex:1 1 0;/);
    expect(appCss).toMatch(/\[data-fill\]>\.cast\{flex:1;gap:0;max-height:none/);
    expect(appCss).toMatch(/\[data-fill\]>\.cast \.cast-who\{display:block/);
  });
});

it("the open microphone list lies over the whole phone, with rows a finger can hit (U43)", async () => {
  onPhone();
  await lobby();
  press("Settings");
  fireEvent.click(await screen.findByRole("combobox", { name: "Microphone" }));
  const list = screen.getByRole("listbox", { name: "Microphone" });
  // In the drawer it was cut off and faded.
  expect(list.parentElement!.className).toBe("ph");
  expect(phoneCss).toMatch(/\.ph \.sel-list \.mi\{height:44px;font-size:16px\}/);
  fireEvent.click(within(list).getByRole("option", { name: "Built-in microphone" }));
  expect(screen.queryByRole("listbox")).toBeNull();
  // The drawer is still open.
  expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
});

describe("the page before the app is there (U45)", () => {
  /** The page as it is served, with its own script run. */
  function page(languages: string[]) {
    vi.stubGlobal("navigator", { languages });
    const html = startPage().transformIndexHtml(readFileSync("client/web/index.html", "utf8"));
    const from = new DOMParser().parseFromString(html, "text/html");
    const box = document.createElement("div");
    box.append(...from.getElementById("root")!.childNodes);
    document.body.append(box);
    new Function("addEventListener", from.querySelector("body>script:not([src])")!.textContent!)((name: string, f: (e: unknown) => void) => { heard[name] = f; });
    return box;
  }
  let heard: Record<string, (e: unknown) => void>;
  beforeEach(() => { heard = {}; localStorage.clear(); });
  afterEach(() => { document.getElementById("start")?.parentElement!.remove(); document.documentElement.lang = ""; });

  it("says it is loading, in the browser's language", () => {
    expect(within(page(["pl-PL"])).getByRole("status").textContent).toBe("Wczytywanie…");
    expect(document.documentElement.lang).toBe("pl");
  });

  it("goes by the language picked in the app, and is in English when it has none of them", () => {
    localStorage.setItem("letsdubit.language", "pl");
    expect(page(["en-GB"]).textContent).toContain("Wczytywanie…");
    document.getElementById("start")!.parentElement!.remove();
    localStorage.clear();
    expect(page(["de"]).textContent).toContain("Loading…");
  });

  it.each([
    ["the app's code didn't arrive", () => heard.error({ target: document.createElement("script") })],
    ["the player core didn't", () => heard.unhandledrejection({ target: window })],
  ])("offers Reload when %s", (_why, fail) => {
    const box = page(["en-GB"]);
    fail();
    const start = box.querySelector<HTMLElement>("#start")!;
    expect(start.dataset.state).toBe("failed");
    expect(start.textContent).toContain("Failed to load Let's dub it!");
    expect(within(box).getByRole("status").textContent).toBe("Check your internet connection, then reload the page.");
    expect(within(box).getByRole("button", { name: "Reload" })).toBeTruthy();
  });

  it("a picture that doesn't load is no reason", () => {
    const box = page(["en-GB"]);
    heard.error({ target: document.createElement("img") });
    expect(box.querySelector<HTMLElement>("#start")!.dataset.state).toBe("loading");
  });

  it("has its words in every language", () => {
    for (const words of Object.values(startWords())) for (const text of Object.values(words)) expect(text).toBeTruthy();
  });
});

describe("small slips on a phone (U47)", () => {
  it("the playhead follows a finger on the waveform", async () => {
    onPhone();
    await record();
    const lane = document.querySelector<HTMLElement>('.ph-lane[data-track="original"]')!;
    lane.getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
    const head = () => parseFloat(document.querySelector<HTMLElement>(".rec-head")!.style.left);
    const at = (type: string, clientX: number, buttons: number) => fireEvent(lane, new MouseEvent(type, { bubbles: true, clientX, buttons }));
    await act(async () => { at("pointerdown", 20, 1); });
    expect(head()).toBeCloseTo(20, 0);
    await act(async () => { at("pointermove", 70, 1); });
    expect(head()).toBeCloseTo(70, 0);
    // A mouse that only passes over it moves nothing.
    await act(async () => { at("pointermove", 10, 0); });
    expect(head()).toBeCloseTo(70, 0);
    expect(phoneCss).toMatch(/\n\.ph-lane\{[^}]*touch-action:none/);
  });

  it("Enter in the lobby's name sends it and closes the keyboard", async () => {
    onPhone();
    const b = await lobby();
    const renamed = vi.spyOn(b.player, "rename");
    press("Settings");
    const name = await screen.findByLabelText("Your name");
    name.focus();
    fireEvent.change(name, { target: { value: "Samuel" } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(document.activeElement).not.toBe(name);
    expect(renamed.mock.calls).toEqual([["Samuel"]]);
  });

  it("there is room between the buttons at 320 px, and around the seek bar sideways", () => {
    expect(phoneCss).toMatch(/@media \(max-width:359px\)\{\s*\.ph-dock\[data-spread\]\{padding-inline:4px\}\s*\.ph-dock\[data-spread\]>\.ph-ib\{width:48px;/);
    expect(phoneCss).toMatch(/\n {2}\.ph-result \.player-seek\{margin:0 4px\}/);
  });

  it("subtitles in full screen sit on the picture: upright, the video is no taller than it", async () => {
    await result();
    const video = document.querySelector("video")!;
    Object.defineProperties(video, { videoWidth: { value: 1440 }, videoHeight: { value: 1080 } });
    fireEvent.loadedMetadata(video);
    expect(video.style.getPropertyValue("--shape")).toBe(String(4 / 3));
    expect(appCss).toMatch(/@media \(orientation:portrait\)\{\.player\[data-full\] video\{position:relative;[^}]*height:auto;aspect-ratio:var\(--shape\)\}\}/);
  });
});

it("at 150% zoom Result's video stays beside the downloads and gets smaller (U51)", async () => {
  await result();
  expect(document.querySelector(".panes.result>.export-stage .player")).toBeTruthy();
  const low = appCss.slice(appCss.indexOf("@media (min-width:641px) and (max-width:900px) and (max-height:700px)"));
  expect(low).toMatch(/\.panes\.result\{flex-direction:row/);
  expect(low).toMatch(/\.result \.player:not\(\[data-full\]\)>\.stage\{flex:1 1 0;aspect-ratio:auto\}/);
});

// Seen on a MacBook with a phone-sized window on its side, 2 Jan: "Lu…", and "Not allowed by the host" under the button.
it("the downloads in a low window are wide enough for their names", () => {
  const low = appCss.slice(appCss.indexOf("@media (min-width:641px) and (max-width:900px) and (max-height:700px)"));
  expect(low).toMatch(/\.result>\.export-side\{width:320px;/);
});

// Seen there too: paused in full screen, the bar covered the subtitles.
it("in full screen the subtitles are above the bar while it's there", () => {
  const bar = String.raw`\.player\[data-full\]:is\(:not\(\[data-idle\]\),:has\(>\.stage-bar :focus-visible\)\) video`;
  expect(appCss).toMatch(new RegExp(`${bar}::-webkit-media-text-track-container\\{transform:translateY\\(-48px\\)\\}`));
  // Firefox has no such name.
  expect(appCss).toMatch(new RegExp(`@supports \\(-moz-appearance:none\\)\\{${bar}\\{height:calc\\(100% - 48px\\)\\}`));
});

it("Join a party keeps the microphone's place while the browser asks (U54)", async () => {
  const b = browser("KXR-428", "Sam");
  let allow!: (s: MicState) => void;
  b.mic.open = () => new Promise<MicState>((r) => { allow = r; });
  render(<App platform={b.platform} />);
  const mic = await screen.findByLabelText<HTMLButtonElement>("Microphone");
  const parts = () => [...document.querySelector(".mic")!.children].filter((e) => !e.classList.contains("sr")).map((e) => e.className.split(" ")[0]);
  const asked = parts();
  expect(mic.disabled).toBe(true);
  expect(mic.textContent).toBe("Asking for your microphone…");
  expect((screen.getByRole("button", { name: "Record" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("switch", { name: "Hear myself" }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => allow("allowed"));
  await waitFor(() => expect(screen.getByLabelText<HTMLButtonElement>("Microphone").disabled).toBe(false));
  expect(parts()).toEqual(asked);
});
