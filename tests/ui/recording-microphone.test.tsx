// DUB-123: findings 6, 7, 47, 48, 49, 55, 120, 13, 178 and 179 of the tests of 24 December. Jakub, 24 Dec: "1. do not
// detect silent takes. you can just give notification but thats it. do the rest".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { browserMic } from "../../client/ui/src/adapters/browser";
import { NotifyProvider } from "../../client/ui/src/features/notifications/NotifyContext";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { ClipFile, MicState, Project, Recording, Script } from "../../client/ui/src/ports";
import { browser, desktopPlayer, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
import { retake } from "./fakes/still";
import { choose, optionsOf } from "./fakes/select";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [
    { id: "a", character: "v", startMs: 4_000, endMs: 5_000, text: "Hold the course." },
    { id: "b", character: "v", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map." },
    { id: "c", character: "v", startMs: 20_000, endMs: 21_500, text: "Seal it." },
  ],
};

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const video = () => document.querySelector("video") as HTMLVideoElement;
const tick = (s: number) => act(async () => {
  video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const items = () => within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button");
const states = () => items().map((b) => within(b).getByRole("img").getAttribute("aria-label"));
const current = () => items().findIndex((b) => b.getAttribute("aria-current") === "step");

/** A mic that can go away: `drop` says so as browserMic does. */
class DroppingMic extends FakeMic {
  drop: (s: MicState) => void = () => {};
  sound: Recording | null = null;
  async open(id: string | null, onLevel: (l: number, peak: number) => void, onBack?: (s: MicState) => void) {
    this.drop = (s) => { this.state = s; onBack?.(s); };
    return super.open(id, onLevel);
  }
  async stopTake() { const r = await super.stopTake(); return this.sound ?? r; }
}

async function open(seed: (t: FakeTakes) => void = () => {}, party = false) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  seed(takes);
  const mic = new DroppingMic("allowed");
  const done = vi.fn();
  const notify = vi.fn();
  const r = render(<NotifyProvider value={notify}><RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} party={party} onDone={done} /></NotifyProvider>);
  await waitFor(() => expect(items()).toHaveLength(3));
  await waitFor(() => expect(button(/^(Record|Retake)/).disabled).toBe(false));
  return { takes, mic, done, notify, r };
}
const recordA = async () => { fireEvent.click(button(/^(Record|Retake)/)); await tick(4); await tick(6); };

describe("6. A take with no sound", () => {
  it("counts as recorded, and a notification says there is no sound", async () => {
    const { mic, takes, notify } = await open();
    mic.loud = 0;
    await recordA();
    await waitFor(() => expect(states()[0]).toMatch(/^Recorded/));
    expect(takes.saved).toHaveLength(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toMatchObject({ title: "This take has no sound. Is your microphone muted?" });
  });

  it("one with a voice says nothing", async () => {
    const { notify, takes } = await open();
    await recordA();
    await waitFor(() => expect(takes.saved).toHaveLength(1));
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("7. A take on a line left for later", () => {
  it("is kept by Finish early, and isn't counted as missing", async () => {
    const { takes, done } = await open((t) => { t.seed("p", "a", "kept", 4_000); t.seed("p", "b", "later", 10_000); });
    expect(screen.getByText("1 left")).toBeTruthy();
    fireEvent.click(button(/^Finish early/));
    expect(screen.getByRole("alertdialog").textContent).toContain("1 line has no take yet");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(takes.calls).toContain("keep b");
  });

  it("is kept when a party's Record is left", async () => {
    const { takes, r } = await open((t) => t.seed("p", "b", "later", 10_000), true);
    r.unmount();
    expect(takes.calls).toContain("keep b");
  });
});

describe("48. Lines the host already has", () => {
  const REC: Recording = { rate: 48_000, samples: new Float32Array(10) };
  it("are kept, until they are recorded again", async () => {
    const sent: string[] = [];
    const t = new PartyTakes(SCRIPT.lines, (line) => { sent.push(line); });
    t.setKept(["b"]);
    const of = async () => (await t.list()).map((x) => x.state);
    expect(await of()).toEqual(["todo", "kept", "todo"]);
    await t.keep("p", "b");
    expect(sent).toEqual([]);
    await t.later("p", "b", true);
    await t.later("p", "b", false);
    expect(await of()).toEqual(["todo", "kept", "todo"]);
    await t.save("p", "b", 10_000, REC);
    expect(await of()).toEqual(["todo", "recorded", "todo"]);
  });

  it.each(["browser", "desktop"])("show as Saved after coming back, and Next line and Finish work on them (%s)", async (where) => {
    const d = where === "browser" ? browser() : desktopPlayer();
    const clip = (l: Script["lines"][number]): ClipFile => ({ line: { ...l, character: "Vela" }, leadMs: 1000, url: `blob:${l.id}` });
    d.player.clipFiles = SCRIPT.lines.map(clip);
    render(<App platform={d.platform} />);
    if (where === "desktop") await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", people: [], kept: ["a", "b", "c"],
      roles: [{ name: "Vela", colour: "#A98BFF", lines: 3, playedBy: "Ola", kept: 3 }], clips: [{ character: "Vela", count: 3 }], recording: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    await waitFor(() => expect(states()).toEqual(["Saved", "Saved", "Saved"]));
    expect(screen.queryByText("Not recorded")).toBeNull();
    expect(button(/^Retake/)).toBeTruthy();
    expect(button(/^Finish/).disabled).toBe(false);
  });
});

describe("49. Lines left for later come back before Finish", () => {
  it("each once; the last one can be finished without a take", async () => {
    const { takes, done } = await open((t) => { t.seed("p", "a", "recorded", 4_000); t.seed("p", "b", "later"); t.seed("p", "c", "later"); });
    const enter = () => act(async () => { fireEvent.keyDown(document.body, { key: "Enter" }); });
    expect(screen.queryByRole("button", { name: /^Finish\s*Enter$/ })).toBeNull();
    await enter();
    expect(current()).toBe(1);
    expect(button(/^Next line/).disabled).toBe(false);
    await enter();
    expect(current()).toBe(2);
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(button(/^Finish\s*Enter$/));
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(takes.calls.filter((c) => c.startsWith("keep"))).toEqual(["keep a"]);
  });
});

describe("47 and 179. Record's keys", () => {
  it("Enter goes on after a click on the line", async () => {
    const { takes } = await open((t) => t.seed("p", "a", "recorded", 4_000));
    items()[0].focus();
    fireEvent.pointerDown(items()[0]);
    fireEvent.click(items()[0]);
    // Not prevented, the browser would press the line again.
    expect(fireEvent.keyDown(items()[0], { key: "Enter" })).toBe(false);
    await waitFor(() => expect(takes.calls).toContain("keep a"));
  });

  it("R, Space and L work after the slider, the box and the microphone list were used", async () => {
    const { mic, takes } = await open();
    // Recording closes the sliders, so Escape stops it.
    const slider = () => screen.queryByRole("slider", { name: "Original sound" }) ?? (fireEvent.click(button("What you hear")), screen.getByRole("slider", { name: "Original sound" }));
    const box = () => screen.getByLabelText("Match original volume");
    const list = () => screen.getByRole("combobox", { name: "Microphone" });
    for (const on of [slider, box, list]) {
      on().focus();
      fireEvent.keyDown(on(), { key: "r" });
      expect(mic.held).toBe(true);
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(mic.held).toBe(false);
      on().focus();
      expect(fireEvent.keyDown(on(), { key: " " })).toBe(false);
      // Or Space would tick the box as well.
      expect(document.activeElement).toBe(document.body);
      fireEvent.click(button(/^Stop/));
    }
    fireEvent.keyDown(slider(), { key: "l" });
    await waitFor(() => expect(takes.calls).toContain("later a true"));
  });

  it("a control reached with Tab keeps its own Space and Enter, and the slider its arrows", async () => {
    await open();
    const box = screen.getByLabelText("Match original volume");
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(fireEvent.keyDown(box, { key: " " })).toBe(true);
    expect(fireEvent.keyDown(items()[2], { key: "Enter" })).toBe(true);
    fireEvent.click(button("What you hear"));
    expect(fireEvent.keyDown(screen.getByRole("slider", { name: "Original sound" }), { key: "ArrowDown" })).toBe(true);
    expect(current()).toBe(0);
  });

  it("an open list keeps the keys", async () => {
    const { mic } = await open();
    fireEvent.click(screen.getByRole("combobox", { name: "Microphone" }));
    fireEvent.keyDown(document.activeElement!, { key: "r" });
    expect(mic.held).toBe(false);
  });

  it("they rest behind Finish early?, also after a click beside it", async () => {
    const { mic, takes } = await open((t) => t.seed("p", "a", "recorded", 4_000));
    fireEvent.click(button(/^Finish early/));
    for (const key of ["r", " ", "l", "Enter"]) fireEvent.keyDown(document.body, { key });
    expect(mic.held).toBe(false);
    expect(takes.calls.filter((c) => /^(keep|later)/.test(c))).toEqual([]);
  });
});

describe("55. Stop as the countdown ends", () => {
  it("is a take called off: nothing saved, nothing said", async () => {
    const { mic, takes, notify } = await open();
    mic.sound = { rate: 48_000, samples: new Float32Array(480) };
    fireEvent.click(button(/^Record/));
    await tick(4.02);
    await act(async () => { fireEvent.click(button(/^Stop/)); });
    await waitFor(() => expect(button(/^Record/)).toBeTruthy());
    expect(takes.saved).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
    expect(document.querySelector(".message")).toBeNull();
    expect(video().currentTime).toBe(4);
  });
});

describe("120. The microphone goes away during a take", () => {
  it("what was said is the take, and the bar says why it ended", async () => {
    const { mic, takes } = await open();
    fireEvent.click(button(/^Record/));
    await tick(4.5);
    await act(async () => mic.drop("allowed"));
    expect(takes.saved).toHaveLength(1);
    expect(screen.getByText("The microphone was disconnected.")).toBeTruthy();
    // The next one records again.
    fireEvent.click(await retake());
    await tick(4); await tick(6);
    await waitFor(() => expect(takes.saved).toHaveLength(2));
  });

  it("in the countdown nothing is saved; with no other microphone it says so, and the list stays", async () => {
    const { mic, takes } = await open();
    mic.devices = async () => mic.list;
    fireEvent.click(button(/^Record/));
    await act(async () => mic.drop("missing"));
    expect(takes.saved).toEqual([]);
    expect(screen.getByText("No microphone was found.")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Microphone" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a microphone that gives nothing never makes an empty take in silence", async () => {
    const { mic, takes } = await open();
    mic.sound = { rate: 48_000, samples: new Float32Array(0) };
    fireEvent.click(button(/^Record/));
    await tick(4); await tick(5.5); await tick(6);
    await screen.findByText("The microphone gave no sound, so there is no take.");
    expect(takes.saved).toEqual([]);
  });
});

describe("13 and 120. The browser's microphone", () => {
  type Track = { id: string; readyState: string; onended: (() => void) | null; stop(): void };
  let plugged: string[] = [];
  let on: Track[] = [];
  let bytes = 0;
  let badSound = false;
  const media = Object.assign(new EventTarget(), {
    getUserMedia: async ({ audio }: { audio: { deviceId?: { exact: string } } }) => {
      const id = audio.deviceId?.exact ?? plugged[0];
      if (!id || !plugged.includes(id)) throw new DOMException("no", audio.deviceId ? "OverconstrainedError" : "NotFoundError");
      const track: Track = { id, readyState: "live", onended: null, stop() { this.readyState = "ended"; on = on.filter((t) => t !== track); } };
      on.push(track);
      return { getTracks: () => [track] };
    },
    enumerateDevices: async () => plugged.map((id) => ({ kind: "audioinput", deviceId: id, label: id })),
  });
  const settle = () => new Promise((r) => setTimeout(r, 5));
  const change = async () => { media.dispatchEvent(new Event("devicechange")); await settle(); };
  const unplug = async (id: string) => {
    plugged = plugged.filter((x) => x !== id);
    for (const t of on.filter((x) => x.id === id)) { t.readyState = "ended"; on = on.filter((x) => x !== t); recorders.forEach((r) => r.lose()); t.onended?.(); }
    await change();
  };
  const plug = async (id: string) => { plugged.push(id); await change(); };
  let recorders: { lose(): void }[] = [];
  const now = () => on.map((t) => t.id);

  beforeEach(() => {
    plugged = ["built-in", "usb"]; on = []; bytes = 8; badSound = false; recorders = [];
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: media });
    vi.stubGlobal("AudioContext", class {
      state = "running"; sampleRate = 48_000; destination = {};
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createAnalyser() { return { fftSize: 4, getFloatTimeDomainData() {} }; }
      createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
      async decodeAudioData() {
        if (badSound) throw new DOMException("Unable to decode audio data", "EncodingError");
        return { length: 2, sampleRate: 48_000, numberOfChannels: 1, getChannelData: () => new Float32Array([0.5, 0.5]) };
      }
    });
    vi.stubGlobal("Blob", class { arrayBuffer() { return Promise.resolve(new ArrayBuffer(bytes)); } });
    vi.stubGlobal("MediaRecorder", class {
      state = "inactive"; mimeType = "audio/webm";
      ondataavailable: ((e: { data: object }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor() { recorders.push(this); }
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; setTimeout(() => { this.ondataavailable?.({ data: {} }); this.onstop?.(); }, 0); }
      /** Its microphone is gone: it stops by itself. */
      lose() { if (this.state === "recording") this.stop(); }
    });
  });

  it("a picked one that isn't there gives the default one, and is taken again once it's back", async () => {
    plugged = ["built-in"];
    const back: MicState[] = [];
    const m = browserMic();
    expect(await m.open("usb", () => {}, (s) => back.push(s))).toBe("allowed");
    expect(now()).toEqual(["built-in"]);
    await plug("other");
    expect([now(), back]).toEqual([["built-in"], []]);
    await plug("usb");
    expect([now(), back]).toEqual([["usb"], ["allowed"]]);
    m.close();
    expect(now()).toEqual([]);
  });

  it("one unplugged while open is replaced by the default one, and the next take has sound", async () => {
    const back: MicState[] = [];
    const m = browserMic();
    await m.open("usb", () => {}, (s) => back.push(s));
    m.hold(true);
    m.startRecording();
    await unplug("usb");
    expect([now(), back]).toEqual([["built-in"], ["allowed"]]);
    // What was said until then.
    expect((await m.stopTake()).samples).toHaveLength(2);
    m.hold(true);
    m.startRecording();
    expect((await m.stopTake()).samples).toHaveLength(2);
    m.close();
  });

  it("with no other one it says so, and goes on once one is plugged in", async () => {
    plugged = ["usb"];
    const back: MicState[] = [];
    const m = browserMic();
    await m.open(null, () => {}, (s) => back.push(s));
    await unplug("usb");
    expect(back).toEqual(["missing"]);
    await plug("usb");
    expect([now(), back]).toEqual([["usb"], ["missing", "allowed"]]);
    m.close();
  });

  it("a recording goes on when another one is plugged in", async () => {
    plugged = ["built-in"];
    const m = browserMic();
    await m.open("usb", () => {});
    m.hold(true);
    m.startRecording();
    await plug("usb");
    expect(now()).toEqual(["built-in"]);
    await m.stopTake();
    m.close();
  });

  it("55: a recording stopped as it began has no samples instead of failing", async () => {
    const m = browserMic();
    await m.open(null, () => {});
    badSound = true;
    m.startRecording();
    expect((await m.stopTake()).samples).toHaveLength(0);
    m.close();
  });

  it("120: a longer recording that can't be read has no samples either, not the browser's own error", async () => {
    const m = browserMic();
    await m.open(null, () => {});
    badSound = true;
    const clock = vi.spyOn(performance, "now").mockReturnValue(0);
    m.startRecording();
    clock.mockReturnValue(3000);
    expect((await m.stopTake()).samples).toHaveLength(0);
    clock.mockRestore();
    m.close();
  });
});

describe("178. One microphone for Record, the lobby and Settings", () => {
  it.each(["browser", "desktop"])("picked in Record, it is the lobby's too, and only one of them has it open (%s)", async (where) => {
    const d = where === "browser" ? browser() : desktopPlayer();
    d.player.clipFiles = [{ line: { ...SCRIPT.lines[0], character: "Vela" }, leadMs: 1000, url: "blob:a" }];
    render(<App platform={d.platform} />);
    if (where === "desktop") await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", people: [],
      roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola" }], clips: [{ character: "Vela", count: 1 }], recording: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    const picker = () => screen.getByRole("combobox", { name: "Microphone" });
    await choose(picker, "built-in");
    await waitFor(() => expect(d.mic.opened.at(-1)).toBe("built-in"));
    expect(d.mic.opened.filter((x) => x === "built-in")).toHaveLength(1);
    expect(d.micChoice.id).toBe("built-in");
    // Record's own level still moves: the lobby didn't take the microphone.
    act(() => d.mic.level!(1, 1));
    expect(screen.getByRole("img", { name: "Microphone level" }).querySelectorAll(".on")).toHaveLength(10);
    act(() => d.player.emit({ cancelled: true, recording: false }));
    await waitFor(() => expect(picker().textContent).toContain("Built-in microphone"));
    await waitFor(() => expect(d.mic.opened.at(-1)).toBe("built-in"));
  });
});

describe("13. The lobby's list", () => {
  it("stays usable when no microphone could be opened but some are there", async () => {
    const b = browser("KXR-428");
    b.mic.state = "blocked";
    b.mic.devices = async () => b.mic.list;
    render(<App platform={b.platform} />);
    await screen.findByText(/needs your microphone/);
    const picker = () => screen.getByLabelText("Microphone");
    await waitFor(() => expect((picker() as HTMLButtonElement).disabled).toBe(false));
    expect(optionsOf(picker)).toHaveLength(3);
    b.mic.state = "allowed";
    await choose(picker, "built-in");
    await waitFor(() => expect(b.mic.opened.at(-1)).toBe("built-in"));
    await waitFor(() => expect(screen.queryByText(/needs your microphone/)).toBeNull());
  });
});
