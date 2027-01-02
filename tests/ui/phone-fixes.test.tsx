// DUB-216: what the bug hunt of 1 January found on phones and in the browser. Jakub, 2 Jan: "Phone = smaller browser so you
// can test it locally."
import { readFileSync } from "node:fs";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browserMic } from "../../client/ui/src/adapters/browser";
import { wasmPlayer, type MakeCore } from "../../client/ui/src/adapters/wasm";
import { Slider } from "../../client/ui/src/components/Slider";
import { ValueField } from "../../client/ui/src/components/ValueField";
import { useMic } from "../../client/ui/src/features/player/useMic";
import type { ClipFile, PlayerView } from "../../client/ui/src/ports";
import { FakeMic, browser } from "./fakes/platform";
import { onPhone } from "./fakes/phone";

const clip = (id: string, startMs: number, text: string): ClipFile => ({ line: { id, character: "Vela", startMs, endMs: startMs + 2_000, text }, url: `blob:${id}`, leadMs: 3_000 });
const CLIPS = [clip("1", 5_000, "All hands on deck!"), clip("2", 9_000, "Seal it.")];
const LOBBY: Partial<PlayerView> = {
  status: "joined", me: 2, name: "Sam", code: "KXR-428", hostName: "Ola", project: "Pilot", clips: [{ character: "Vela", count: 2 }],
  roles: [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Sam", kept: 0, takes: 0 }], people: [{ peer: 2, name: "Sam", device: "browser", connected: true }],
};
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const code = () => screen.getByLabelText("Lobby code") as HTMLInputElement;
const nameField = () => screen.getByLabelText("Name") as HTMLInputElement;
const css = readFileSync("client/ui/src/components/phone/phone.css", "utf8");

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, "", "/"); localStorage.clear(); sessionStorage.clear(); });

function open(link: string | undefined = "KXR-428", name = "Sam") {
  const b = browser(link, name);
  b.player.clipFiles = CLIPS;
  render(<App platform={b.platform} />);
  return b;
}
async function record() {
  const b = open();
  await act(async () => b.player.emit(LOBBY));
  await act(async () => b.player.emit({ recording: true, game: 1 }));
  press("Record your lines");
  return b;
}

describe("Join a party with a phone's keyboard", () => {
  beforeEach(() => void onPhone());

  it("Next on the code goes to Name, also with a name there, and doesn't join (B74)", () => {
    const b = open("");
    code().focus();
    fireEvent.change(code(), { target: { value: "KXR428" } });
    expect(fireEvent.keyDown(code(), { key: "Enter" })).toBe(false);
    expect(document.activeElement).toBe(nameField());
    expect(b.player.joins).toEqual([]);
  });

  it("Go on Name closes the keyboard, so the reason isn't behind it, and joins when it can (B69)", () => {
    const b = open();
    nameField().focus();
    fireEvent.keyDown(nameField(), { key: "Enter" });
    expect(document.activeElement).toBe(document.body);
    expect(b.player.joins).toEqual([{ code: "KXR-428", name: "Sam" }]);
  });

  it("Go without a code joins nothing, but closes the keyboard too (B69)", () => {
    const b = open("");
    nameField().focus();
    fireEvent.keyDown(nameField(), { key: "Enter" });
    expect(document.activeElement).toBe(document.body);
    expect(b.player.joins).toEqual([]);
  });

  it("an error keeps the field it's about in view (B70)", () => {
    const seen: Element[] = [];
    Element.prototype.scrollIntoView = function () { seen.push(this); };
    open("");
    code().focus();
    fireEvent.change(code(), { target: { value: "KXR428" } });
    expect(seen).toEqual([]);
    fireEvent.change(code(), { target: { value: "KX0-111" } });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(seen).toEqual([code()]);
  });

  it("the button makes room when the keyboard leaves little (B70)", () => {
    const low = /@media \(max-height:340px\) and \(max-width:519px\)\{([\s\S]*?)\n\}/.exec(css)![1];
    expect(low).toMatch(/\.ph-join>\.ph-dock\{min-height:0;/);
    expect(low).toMatch(/\.ph-big>span\{display:none\}/);
  });
});

describe("Record on a phone", () => {
  beforeEach(() => void onPhone());

  it("Back closes the open drawer first, and Record stays (B68)", async () => {
    await record();
    await screen.findByLabelText("Line 1 of 2");
    press("More");
    await screen.findByRole("dialog", { name: "More" });
    await act(async () => { history.back(); await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByRole("dialog", { name: "More" })).toBeNull();
    expect(screen.getByLabelText("Line 1 of 2")).toBeTruthy();
  });

  it("the next line has its own text, which starts at its top (B71)", async () => {
    await record();
    await screen.findByLabelText("Line 1 of 2");
    const first = screen.getByText("All hands on deck!");
    press("Leave for later");
    expect(await screen.findByText("Seal it.")).not.toBe(first);
  });

  it("a video the browser doesn't play calls the countdown off, with the microphone (B75)", async () => {
    const b = await record();
    await waitFor(() => expect(button("Record").disabled).toBe(false));
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(async () => { throw new DOMException("no", "NotAllowedError"); });
    await act(async () => press("Record"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Stop" })).toBeNull(), { timeout: 4_000 });
    expect(button("Record")).toBeTruthy();
    expect(b.mic.recording).toBe(false);
  });

  // Jakub, 2 Jan, on an iPhone whose microphone was in use: "the countdown stopps at 2 and i cant record any further".
  const stuck = async (peak: number) => {
    const b = await record();
    await waitFor(() => expect(button("Record").disabled).toBe(false));
    await act(async () => press("Record"));
    const video = document.querySelector("video")!;
    await act(async () => { video.currentTime = 1.2; b.mic.level?.(peak, peak); });
    expect(button("Stop")).toBeTruthy();
    expect(b.mic.held).toBe(true);
    return b;
  };
  const back = () => waitFor(() => expect(button("Record").disabled).toBe(false), { timeout: 8_000 });

  it("a countdown whose video is held ends, says so, and Record works again", async () => {
    const b = await stuck(0);
    await back();
    expect(screen.getByText("The microphone gave no sound, so there is no take.")).toBeTruthy();
    expect(b.mic.held).toBe(false);
    await act(async () => press("Record"));
    expect(button("Stop")).toBeTruthy();
    expect(b.mic.held).toBe(true);
    expect(screen.queryByText("The microphone gave no sound, so there is no take.")).toBeNull();
  }, 12_000);

  it("says so too when the phone pauses the video itself", async () => {
    await stuck(0);
    await act(async () => void fireEvent.pause(document.querySelector("video")!));
    expect(screen.getByText("The microphone gave no sound, so there is no take.")).toBeTruthy();
    // A press right then was lost (found on Jakub's MacBook, 2 Jan): Record is off until a press counts.
    expect(button("Record").disabled).toBe(true);
    await back();
    await act(async () => press("Record"));
    expect(button("Stop")).toBeTruthy();
  });

  it("with a microphone that is heard, the video is what can't be played", async () => {
    await stuck(0.3);
    await back();
    expect(screen.getByText("This video can't be played.")).toBeTruthy();
  }, 12_000);
});

it("a slider goes back when the finger was scrolling (B67)", () => {
  const said: number[] = [];
  const Box = () => { const [v, set] = useState(100); return <Slider aria-label="Original sound" min={0} max={100} value={v} onChange={(e) => { said.push(Number(e.target.value)); set(Number(e.target.value)); }} />; };
  render(<Box />);
  const slider = screen.getByRole("slider") as HTMLInputElement;
  fireEvent(slider, pointer("pointerdown"));
  fireEvent.change(slider, { target: { value: "20" } });
  fireEvent(slider, pointer("pointercancel"));
  expect(said).toEqual([20, 100]);
  expect(slider.value).toBe("100");
  // Let go as usual, it stays.
  fireEvent(slider, pointer("pointerdown"));
  fireEvent.change(slider, { target: { value: "30" } });
  fireEvent(slider, pointer("pointerup"));
  fireEvent(slider, pointer("pointercancel"));
  expect(slider.value).toBe("30");
});
const pointer = (type: string) => Object.assign(new MouseEvent(type, { bubbles: true }), { pointerType: "touch" });

it("a value below zero can be typed on an iPhone, whose number keyboard has no minus (B73)", () => {
  const field = (min: number) => <ValueField label={`from ${min}`} value={0} text="0" min={min} max={5} step={0.1} onChange={() => {}} />;
  render(<>{field(-5)}{field(0)}</>);
  expect(screen.getByLabelText("from -5").getAttribute("inputmode")).toBe("text");
  expect(screen.getByLabelText("from 0").getAttribute("inputmode")).toBe("decimal");
});

describe("Press and hold (B76)", () => {
  const menu = (el: Element) => fireEvent.contextMenu(el);
  it("offers Paste in a phone's fields, and nowhere else", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", addEventListener: () => {}, removeEventListener: () => {} }));
    open("");
    expect(menu(code())).toBe(true);
    expect(menu(screen.getByRole("heading", { name: "Join a party" }))).toBe(false);
  });
  it("with a mouse the app keeps its own", () => {
    open("");
    expect(menu(code())).toBe(false);
  });
});

it("turning a tablet goes on with the video where it was (B72)", async () => {
  const phone = onPhone();
  const b = open();
  b.player.files = { video: "blob:video", zip: { name: "Pilot.zip", url: "blob:zip" } } as never;
  await act(async () => b.player.emit({ ...LOBBY, recording: true }));
  await act(async () => b.player.emit({ recording: false, result: { got: 2, of: 2 } }));
  const video = await waitFor(() => { const v = document.querySelector("video")!; expect(v).toBeTruthy(); return v; });
  video.currentTime = 42;
  Object.defineProperty(video, "paused", { get: () => false });
  await act(async () => phone.widen());
  const wide = await waitFor(() => { const v = document.querySelector("video")!; expect(v).toBeTruthy(); return v; });
  expect(wide).not.toBe(video);
  vi.mocked(HTMLMediaElement.prototype.play).mockClear();
  fireEvent.loadedMetadata(wide);
  expect(wide.currentTime).toBe(42);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
});

describe("The browser", () => {
  it("works when it refuses to remember anything (B78)", async () => {
    const no = () => { throw new DOMException("denied", "SecurityError"); };
    vi.stubGlobal("localStorage", { getItem: no, setItem: no, removeItem: no });
    await record();
    expect((await screen.findAllByText("All hands on deck!"))[0]).toBeTruthy();
    press(/^Record/);
  });

  it("asks for the microphone once its question about the app is answered (B79)", async () => {
    vi.useFakeTimers();
    let focus = true;
    vi.spyOn(document, "hasFocus").mockImplementation(() => focus);
    const b = browser("KXR-428", "Sam");
    render(<App platform={{ ...b.platform, app: { byItself: true, open: () => { focus = false; } } }} />);
    await act(async () => { vi.advanceTimersByTime(5_000); });
    expect(b.mic.opened).toEqual([]);
    focus = true;
    await act(async () => { fireEvent.focus(window); });
    expect(b.mic.opened).toEqual([null]);
  });

  it("Firefox's own question picks the microphone, and the list shows that one (B81)", async () => {
    const mic = Object.assign(new FakeMic(), { used: () => "built-in" });
    const Shown = () => <output>{useMic(mic).device}</output>;
    render(<Shown />);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("built-in"));
    expect(browserMic("other").used!()).toBeNull();
  });

  it("Space presses the button that Tab went to, in Record (B82)", async () => {
    await record();
    (await screen.findAllByText("All hands on deck!"))[0];
    const later = button(/^Leave for later/);
    fireEvent.keyDown(document.body, { key: "Tab" });
    later.focus();
    // Left to the browser, which presses it.
    expect(fireEvent.keyDown(later, { key: " " })).toBe(true);
    expect(screen.queryByRole("button", { name: /^Stop/ })).toBeNull();
  });
});

it("a reloaded tab gives the key it had, so the server knows it's the same player (B49)", async () => {
  const made: string[][] = [];
  const make = ((...a: string[]) => { made.push(a); throw new Error("no server"); }) as unknown as MakeCore;
  for (let i = 0; i < 2; i++) await wasmPlayer(make, "ws://relay.test").join("KXR-428", "Ola").catch(() => {});
  const [first, second] = made.map((a) => a.slice(-2));
  expect(first[1]).toBe("");
  expect(first[0]).toMatch(/^[0-9a-f]{32}$/);
  expect(second[1]).toBe(first[0]);
  expect(second[0]).not.toBe(first[0]);
});
