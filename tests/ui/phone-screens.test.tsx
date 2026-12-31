// DUB-197 (Jakub, 27 Dec): the web app on a phone. Few buttons, right above the browser's bar; the rest in drawers.
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { PHONE } from "../../client/ui/src/components/phone/usePhone";
import type { ClipFile, PlayerView } from "../../client/ui/src/ports";
import { browser } from "./fakes/platform";
import { onPhone } from "./fakes/phone";

const clip = (id: string, character: string, startMs: number, text: string): ClipFile => ({ line: { id, character, startMs, endMs: startMs + 2_000, text }, url: `blob:${id}`, leadMs: 3_000 });
const CLIPS = [clip("1", "Vela", 5_000, "All hands on deck!"), clip("2", "Rook", 9_000, "Seal it."), clip("3", "Vela", 15_000, "Hold the course.")];
const role = (name: string, playedBy: string | null, lines: number, kept = 0) => ({ name, colour: "#A98BFF", lines, playedBy, kept, takes: kept + 1 });
const ROLES = [role("Vela", "Sam", 2), role("Rook", "Sam", 1), role("Bolt", "Max", 5, 3), role("Grandma Ox", null, 3)];
const LOBBY: Partial<PlayerView> = {
  status: "joined", me: 2, name: "Sam", code: "KXR-428", hostName: "Ola", project: "Pilot", roles: ROLES, clips: [{ character: "Vela", count: 2 }, { character: "Rook", count: 1 }],
  people: [{ peer: 2, name: "Sam", device: "browser", connected: true }, { peer: 3, name: "Max", device: "browser", connected: true }],
};
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const css = readFileSync("client/ui/src/components/phone/phone.css", "utf8");

let phone: ReturnType<typeof onPhone>;
beforeEach(() => {
  phone = onPhone();
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, ""); });

function open(set?: (b: ReturnType<typeof browser>) => void) {
  const b = browser("KXR-428", "Sam");
  b.player.clipFiles = CLIPS;
  set?.(b);
  render(<App platform={b.platform} />);
  return b;
}
async function lobby(change: Partial<PlayerView> = {}, set?: (b: ReturnType<typeof browser>) => void) {
  const b = open(set);
  await act(async () => b.player.emit({ ...LOBBY, ...change }));
  return b;
}
async function record(set?: (b: ReturnType<typeof browser>) => void) {
  const b = await lobby({}, set);
  await act(async () => b.player.emit({ recording: true, game: 1 }));
  press("Record your lines");
  await screen.findByLabelText("Line 1 of 3");
  return b;
}

describe("Join a party on a phone", () => {
  it("has no microphone, and a blocked one doesn't stop joining; the lobby is the first to ask for it", async () => {
    const b = open((x) => { x.mic.state = "blocked"; });
    expect(screen.getByRole("heading", { name: "Join a party" })).toBeTruthy();
    expect(screen.queryByText("Microphone")).toBeNull();
    await act(async () => {});
    expect(b.mic.opened).toEqual([]);
    expect(button("Join party").disabled).toBe(false);
    fireEvent.submit(button("Join party").form!);
    expect(b.player.joins).toEqual([{ code: "KXR-428", name: "Sam" }]);
    await act(async () => b.player.emit(LOBBY));
    expect(b.mic.opened).toEqual([null]);
    expect((await screen.findByRole("alert")).textContent).toContain("The microphone is blocked.");
  });

  it("takes the server address in one field, with its default and paste inside", async () => {
    const b = open();
    fireEvent.click(screen.getByRole("radio", { name: "Local" }));
    const field = screen.getByLabelText("Server address") as HTMLInputElement;
    expect(field.value).toBe("192.168.");
    expect(button("Use default").disabled).toBe(true);
    expect(button("Join party").disabled).toBe(true);
    fireEvent.change(field, { target: { value: "192.168.1" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.blur(field);
    expect(screen.getByRole("alert").textContent).toBe("Type the host's address, like 192.168.1.20.");
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { readText: async () => " 192.168.1.20:7000 " } }));
    await act(async () => press("Paste address"));
    expect(field.value).toBe("192.168.1.20:7000");
    fireEvent.submit(field.form!);
    expect(b.player.joins[0].server).toBe("wss://192.168.1.20:7000");
  });

  it("a port that isn't typed is the usual one, and Use default puts the start of an address back", () => {
    const b = open();
    fireEvent.click(screen.getByRole("radio", { name: "Local" }));
    const field = screen.getByLabelText("Server address") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "10.0.0.5" } });
    press("Use default");
    expect(field.value).toBe("192.168.");
    fireEvent.change(field, { target: { value: "10.0.0.5" } });
    fireEvent.submit(field.form!);
    expect(b.player.joins[0].server).toBe("wss://10.0.0.5:6767");
  });

  it("says why it failed", async () => {
    const b = open();
    fireEvent.submit(button("Join party").form!);
    expect(button("Joining…").disabled).toBe(true);
    await act(async () => b.player.emit({ status: "refused", error: "no_such_lobby" }));
    expect(screen.getByRole("alert").textContent).toBe("There is no party with this code.");
  });
});

describe("the lobby on a phone", () => {
  it("shows who is waited for and the cast; the only button at the bottom is Settings, grey", async () => {
    await lobby();
    expect(screen.getByText("Waiting for Ola to start.")).toBeTruthy();
    expect(screen.getByText("3 / 3 clips")).toBeTruthy();
    expect(document.querySelectorAll(".ph-dock button")).toHaveLength(1);
    expect(button("Settings").closest(".ph-big")!.getAttribute("data-look")).toBe("second");
  });

  it("Settings has the code, the people with my name to change, and the microphone", async () => {
    const b = await lobby();
    press("Settings");
    const drawer = screen.getByRole("dialog", { name: "Settings" });
    expect(drawer.textContent).toContain("KXR-428");
    expect(drawer.textContent).toContain("3 / 8");
    const name = within(drawer).getByLabelText("Your name");
    fireEvent.change(name, { target: { value: "Samuel" } });
    fireEvent.blur(name);
    expect(b.player.renames).toEqual(["Samuel"]);
    // Jakub: "hear myself should not be splitted from microphone with divider".
    const mic = (await within(drawer).findByRole("button", { name: "Test mic" })).closest("section")!;
    expect(within(mic).getByRole("switch", { name: "Hear myself" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a name typed as Settings closes is still sent, and the lobby says why it was refused", async () => {
    const b = await lobby();
    press("Settings");
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Max" } });
    fireEvent.click(document.querySelector(".ph-scrim")!);
    expect(b.player.renames).toEqual(["Max"]);
    await act(async () => b.player.emit({ renameError: "name_taken" }));
    expect(screen.getByRole("alert").textContent).toBe("Max is taken. Pick another name.");
  });

  it("Test mic records, Stop plays it back at once, and then it can be tested again", async () => {
    const b = await lobby();
    press("Settings");
    fireEvent.click(await screen.findByRole("button", { name: "Test mic" }));
    expect(b.mic.recording).toBe(true);
    await act(async () => press("Stop"));
    expect(b.mic.playing).toBe(true);
    await act(async () => b.mic.ended!());
    expect(button("Test mic")).toBeTruthy();
  });

  // Jakub, on Settings while recording is on: "this button should not be here".
  it("while recording is on it has only Record your lines, and Back asks before leaving", async () => {
    const b = await lobby();
    await act(async () => b.player.emit({ recording: true }));
    press("Back to lobby");
    await screen.findByRole("button", { name: "Leave party" });
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
    expect(button("Record your lines")).toBeTruthy();
    press("Leave party");
    expect(b.player.leaves).toBe(0);
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "Leave the party?" })).getByRole("button", { name: "Leave the party" }));
    expect(b.player.leaves).toBe(1);
    expect(screen.getByRole("heading", { name: "Join a party" })).toBeTruthy();
  });

  it("Back leaves at once while nothing is recorded", async () => {
    const b = await lobby();
    press("Leave party");
    expect(b.player.leaves).toBe(1);
  });

  it("a party that ended offers another", async () => {
    const b = await lobby();
    await act(async () => b.player.emit({ status: "ended", ended: "lobby_closed" }));
    expect(screen.getByText("The party ended.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Leave party" })).toBeNull();
    press("Join another party");
    expect((screen.getByLabelText("Lobby code") as HTMLInputElement).value).toBe("");
  });
});

describe("Record on a phone", () => {
  it("has five buttons at the bottom, and Back goes to Progress", async () => {
    await record();
    expect([...document.querySelectorAll(".ph-dock button")].map((b) => b.getAttribute("aria-label"))).toEqual(["Your lines", "Preview", "Record", "Next line", "More"]);
    expect(screen.getByText("All hands on deck!")).toBeTruthy();
    press("Back");
    expect(await screen.findByRole("heading", { name: "Progress" })).toBeTruthy();
  });

  it("Your lines picks a line and a character", async () => {
    await record();
    press("Your lines");
    const drawer = screen.getByRole("dialog", { name: "Your lines" });
    fireEvent.click(within(drawer).getByRole("button", { name: "Rook" }));
    expect(drawer.querySelectorAll(".ph-line")).toHaveLength(1);
    expect(screen.getByLabelText("Line 2 of 3")).toBeTruthy();
    fireEvent.click(within(drawer).getByRole("button", { name: "All characters" }));
    fireEvent.click(within(drawer).getByRole("button", { name: /Hold the course/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Line 3 of 3")).toBeTruthy();
  });

  it("More has everything else, each part of its own", async () => {
    await record();
    press("More");
    const drawer = screen.getByRole("dialog", { name: "More" });
    expect(within(drawer).getByRole("heading", { name: "Previous takes" })).toBeTruthy();
    expect(within(drawer).getByRole("group", { name: "Move take start" })).toBeTruthy();
    expect(within(drawer).getByRole("switch", { name: "Match original volume" })).toBeTruthy();
    expect(within(drawer).getByRole("slider", { name: "Volume" })).toBeTruthy();
    // What you hear and the volume are one part (Jakub, 31 Dec: "move it to what you hear in preview section").
    const hear = within(drawer).getByRole("menu", { name: "What you hear" });
    expect(within(hear).getAllByRole("menuitemradio")).toHaveLength(5);
    expect(hear.closest("section")!.contains(within(drawer).getByRole("slider", { name: "Volume" }))).toBe(true);
    expect(within(drawer).getByRole("heading", { name: "Microphone" })).toBeTruthy();
    expect(drawer.querySelectorAll("section")).toHaveLength(5);
    expect(css).toMatch(/\.ph-parts>section\+section\{[^}]*border-top:1px solid/);
  });

  it("Leave for later goes on to the next line", async () => {
    await record();
    await act(async () => press("Leave for later"));
    // The same character's next one.
    expect(screen.getByLabelText("Line 3 of 3")).toBeTruthy();
  });

  it("while it counts down there is only Stop, and no way out", async () => {
    await record();
    await waitFor(() => expect(button("Record").disabled).toBe(false));
    press("Record");
    expect(button("Stop")).toBeTruthy();
    expect(button("Back").disabled).toBe(true);
    expect(button("Notifications").disabled).toBe(true);
    for (const name of ["Your lines", "Preview", "Next line", "More"]) expect(button(name).className).toContain("ph-hid");
    expect(css).toContain(".ph-dock .ph-hid{visibility:hidden}");
    press("Stop");
    expect(button("Record")).toBeTruthy();
  });

  it("a blocked microphone says so, with Try again", async () => {
    const b = await record((x) => { x.mic.state = "blocked"; });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The microphone is blocked.");
    b.mic.state = "allowed";
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(button("Record").disabled).toBe(false));
  });
});

describe("what Jakub found on a real phone (27 Dec)", () => {
  const drawer = () => document.querySelector<HTMLElement>(".ph-drawer")!;
  function touch(type: string, on: Element, y: number, at: number, x = 100) {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(e, { touches: { value: type === "touchend" ? [] : [{ clientX: x, clientY: y }] }, timeStamp: { value: at } });
    act(() => { on.dispatchEvent(e); });
    return e;
  }
  const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

  /** Records the line, 3 seconds into its clip. */
  async function take() {
    await waitFor(() => expect(button("Record").disabled).toBe(false));
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
    const at = (s: number) => act(async () => { video.currentTime = s; fireEvent.timeUpdate(video); });
    await act(async () => press("Record"));
    await at(3);
    await act(async () => press("Stop"));
    expect(button("Retake")).toBeTruthy();
  }

  // "Drawer is not draggable (the page refreshes when i try to)".
  it("a drawer is pulled down to close, and the browser doesn't refresh the page", async () => {
    await lobby();
    press("Settings");
    const grab = document.querySelector(".ph-grab")!;
    touch("touchstart", grab, 200, 0);
    expect(touch("touchmove", grab, 260, 300).defaultPrevented).toBe(true);
    expect(drawer().style.translate).toBe("0 60px");
    // Not far, and slow: back up.
    touch("touchmove", grab, 262, 600);
    touch("touchend", grab, 262, 900);
    expect(drawer().style.translate).toBe("");
    touch("touchstart", grab, 200, 1000);
    touch("touchmove", grab, 340, 1500);
    touch("touchend", grab, 340, 1900);
    await wait(250);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(css).toMatch(/html:has\(\.app\.phone\)[^{]*body\{overscroll-behavior:none\}/);
    expect(css).toMatch(/\.ph-grab\{touch-action:none/);
  });

  it("a short quick pull closes it too, from its content when that is at its top", async () => {
    await lobby();
    press("Settings");
    const list = drawer().querySelector<HTMLElement>(".ph-scroll")!;
    list.scrollTop = 40;
    touch("touchstart", list, 200, 0);
    expect(touch("touchmove", list, 400, 100).defaultPrevented).toBe(false);
    touch("touchend", list, 400, 110);
    await wait(250);
    expect(drawer()).toBeTruthy();
    list.scrollTop = 0;
    touch("touchstart", list, 200, 1000);
    touch("touchmove", list, 250, 1050);
    touch("touchend", list, 250, 1060);
    await wait(250);
    expect(drawer()).toBeNull();
  });

  it("up, sideways and on a slider it isn't pulled", async () => {
    await record();
    press("More");
    const list = drawer().querySelector(".ph-scroll")!;
    touch("touchstart", list, 200, 0);
    expect(touch("touchmove", list, 100, 50).defaultPrevented).toBe(false);
    touch("touchstart", list, 200, 100);
    expect(touch("touchmove", list, 220, 150, 200).defaultPrevented).toBe(false);
    const slider = screen.getByRole("slider", { name: "Volume" });
    touch("touchstart", slider, 200, 200);
    expect(touch("touchmove", slider, 400, 250).defaultPrevented).toBe(false);
    expect(drawer().style.translate).toBe("");
  });

  // "When i close drawer by pressing background and then open it again it moves it too much to the top".
  it("opening a drawer never scrolls the page behind it", async () => {
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    await record();
    focus.mockClear();
    for (const name of ["Your lines", "More", "Your lines"]) {
      press(name);
      expect(focus.mock.lastCall).toEqual([{ preventScroll: true }]);
      fireEvent.click(document.querySelector(".ph-scrim")!);
    }
    expect(into).not.toHaveBeenCalled();
    expect(css).toMatch(/\.app\.phone\{overflow:clip/);
    expect(css).toMatch(/\.ph\{overflow:clip/);
  });

  // "The microphone is in use all time instead of only when im recording".
  it("the microphone is only on while it's used, and as before in a wide window", async () => {
    const b = await lobby();
    expect(b.mic.sparing).toBe(true);
    act(() => phone.widen());
    expect(b.mic.sparing).toBe(false);
  });

  // "Previous takes should be visible as soon as i press retake (since we are clearing current take)", then: "I should nt see
  // previous lines anywhere else other than in the drawer".
  it("Retake's take is in More at once, only there, and comes back with a press", async () => {
    await record();
    await take();
    await act(async () => press("Retake"));
    expect(screen.queryByText("Previous takes")).toBeNull();
    expect(screen.queryByRole("button", { name: "Preview take 1" })).toBeNull();
    press("More");
    expect(within(drawer()).getByRole("button", { name: "Preview take 1" })).toBeTruthy();
    expect(within(drawer()).queryByText("Not recorded")).toBeNull();
    await act(async () => fireEvent.click(within(drawer()).getByRole("button", { name: "Use take 1" })));
    expect(within(drawer()).getByText("Current")).toBeTruthy();
    fireEvent.click(document.querySelector(".ph-scrim")!);
    expect(button("Retake")).toBeTruthy();
  });

  // "Original and your take should have splitter line between them".
  it("a line is between Original and Your take", async () => {
    await record();
    expect(screen.getByText("Your take").parentElement!.matches(".ph-lane+.ph-lane-name")).toBe(true);
    expect(css).toMatch(/\.ph-lane\+\.ph-lane-name\{[^}]*border-top:1px solid var\(--line\)/);
  });

  // "the space for original and your take should be the same". The line on top of each is 1px.
  it("Original and Your take have the same room", () => {
    const px = (rule: RegExp) => Number(rule.exec(css)![1]);
    expect(px(/\.ph-lane\+\.ph-lane-name\{[^}]*margin-top:(\d+)px/)).toBe(px(/\.ph-tracks\{[^}]*padding-bottom:(\d+)px/));
    expect(px(/\.ph-lane\+\.ph-lane-name\{height:(\d+)px/)).toBe(px(/\.ph-lane-name\{[^}]*;height:(\d+)px/) + 1);
  });

  // "Not recorded label should be on the right of Your take".
  it("Not recorded is at the right of Your take, and gone with a take", async () => {
    await record();
    const name = screen.getByText("Your take").parentElement!;
    expect(name.lastElementChild!.textContent).toBe("Not recorded");
    expect(css).toMatch(/\.ph-lane-name\{display:flex;justify-content:space-between/);
    await take();
    expect(name.textContent).toBe("Your take");
  });
});

describe("Progress and Result on a phone", () => {
  it("Progress says what is left, then who is waited for", async () => {
    const b = await lobby();
    await act(async () => b.player.emit({ recording: true }));
    expect(screen.getByText("3 lines left")).toBeTruthy();
    await act(async () => b.player.emit({ roles: ROLES.map((r) => (r.playedBy === "Sam" ? { ...r, kept: r.lines } : r)) }));
    expect(screen.getByText("You're done. Waiting for Max.")).toBeTruthy();
    expect(button("Record your lines").closest(".ph-big")!.getAttribute("data-look")).toBe("second");
  });

  it("Result has the video's controls from the start, the way it comes with its percentage, then Download", async () => {
    const b = await lobby();
    await act(async () => b.player.emit({ recording: true }));
    await act(async () => b.player.emit({ recording: false, result: { got: 42, of: 100 } }));
    expect(screen.getByRole("heading", { name: "Result" })).toBeTruthy();
    expect(screen.getByLabelText("Seek")).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: "Getting the dubbed video" });
    expect(bar.parentElement!.textContent).toBe("42%");
    expect(button("Download Dubbed video").disabled).toBe(true);
    b.player.files = { video: "blob:v", subtitles: "blob:s", zip: { name: "Pilot.zip", size: 9e6 } };
    await act(async () => b.player.emit({ result: { got: 100, of: 100 } }));
    await act(async () => press("Download Pilot.zip"));
    expect(b.player.savedResult).toEqual(["zip"]);
    press("Back to lobby");
    expect(screen.getByRole("heading", { name: "Ola's party" })).toBeTruthy();
  });
});

describe("notifications on a phone", () => {
  // Jakub: "all the notifications should appear under bell icon. no notifications in the corner".
  it("only the bell has them, in a drawer, and they don't pop up once the window gets wider", async () => {
    const b = await lobby();
    await act(async () => b.player.emit({ people: [...LOBBY.people!, { peer: 4, name: "Zoe", device: "browser", connected: true }], recording: true }));
    await act(async () => b.player.emit({ hostAway: true }));
    await act(async () => b.player.emit({ hostAway: false }));
    expect(document.querySelector(".pop, .pops")).toBeNull();
    press(/^Notifications, \d+ new$/);
    const drawer = screen.getByRole("dialog", { name: "Notifications" });
    expect(drawer.textContent).toContain("Ola is back.");
    fireEvent.click(within(drawer).getByRole("button", { name: "Errors" }));
    expect(within(drawer).getByText("No notifications")).toBeTruthy();
    fireEvent.click(within(drawer).getByRole("button", { name: "Mark all as read" }));
    fireEvent.click(within(drawer).getByRole("button", { name: "Close notifications" }));
    expect(button("Notifications")).toBeTruthy();
    act(() => phone.widen());
    expect(document.querySelector(".ph")).toBeNull();
    expect(document.querySelector(".pop")).toBeNull();
  });
});

describe("the phone's layout", () => {
  it("is as high as what is visible, so the browser's bar never covers the buttons", () => {
    expect(css).toMatch(/\.app\.phone\{[^}]*height:100dvh/);
    expect(css).toMatch(/\.ph-dock\{[^}]*env\(safe-area-inset-bottom\)/);
  });
  it("buttons are at least 44 px", () => {
    for (const rule of [/\.ph-ib\{[^}]*width:48px;height:48px/, /\.ph-sq,\.ph \.fld-btn\{[^}]*width:44px;height:44px/, /\.ph-chip\{[^}]*height:44px/, /\.ph-try\{height:44px/]) expect(css).toMatch(rule);
  });
  // Jakub: "this list should also be scrollable when the phone is too small".
  it("a drawer scrolls as a whole when it doesn't fit", () => {
    // Jakub, 31 Dec: "drawer (on phone) should take at most 75% of height so it should start with scrollbar".
    expect(css).toMatch(/\.ph-drawer\{[^}]*max-height:75%/);
    expect(css).toMatch(/\.ph-bar\{[^}]*position:absolute/);
    expect(css).toMatch(/\.ph-scroll\{[^}]*min-height:0;[^}]*overflow:hidden auto/);
  });
  it("a wide window keeps its own screens", () => {
    phone.widen();
    open();
    expect(document.querySelector(".ph")).toBeNull();
    expect(screen.getByText("Microphone")).toBeTruthy();
    expect(PHONE).toContain("max-width: 640px");
  });
});
