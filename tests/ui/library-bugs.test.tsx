// DUB-217, bugs B87, B107 and B111 to B126 of the bug hunt of 1 January. Jakub, 1 Jan: "All obvious bugs can be listed at once and ill accept them in batches".
// The ones in Rust (B106, B112, B114, B115, B126) have their tests beside the code.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { VideosView } from "../../client/ui/src/features/home/LibraryViews";
import { WatchDialog } from "../../client/ui/src/features/home/WatchDialog";
import { useExport } from "../../client/ui/src/features/export/useExport";
import { found, foundAlso, foundAt } from "../../client/ui/src/components/search";
import { tauriPlatform } from "../../client/ui/src/adapters/tauri";
import type { DubbedVideo } from "../../client/ui/src/ports";
import { FakeExport, FakeVideos, playDesktop } from "./fakes/platform";
import { startSolo } from "./fakes/play";
import { findRows, rows } from "./fakes/rows";
import { choose } from "./fakes/select";
import { openSettings } from "./fakes/settings";

const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const open = async (name: string) => { fireEvent.click(await screen.findByRole("link", { name })); };
const video = (project: string, more: Partial<DubbedVideo> = {}): DubbedVideo =>
  ({ folder: `C:\\V\\${project}`, video: `C:\\V\\${project}\\v.mp4`, project, voices: ["Vela, Ola"], lengthMs: 1000, dubbedMs: 1, ...more });
const search = () => screen.getByLabelText("Search library") as HTMLInputElement;
const type = (q: string) => fireEvent.change(search(), { target: { value: q } });
const bar = () => document.querySelector(".footer-status")?.textContent ?? "";

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** The player over Library: its title and its list buttons. */
const title = () => screen.getByRole("dialog").querySelector("h2")!.textContent;
const list = (name: RegExp) => within(screen.getByRole("dialog")).getByRole("button", { name }) as HTMLButtonElement;
function library(...names: string[]) {
  const videos = new FakeVideos();
  videos.rows = names.map((n, i) => video(n, { dubbedMs: names.length - i }));
  for (const v of videos.rows) videos.urls[v.folder] = `asset://${v.project}`;
  return videos;
}

describe("Search", () => {
  it("B117. finds Polish letters without them, and words in any order", () => {
    expect(found("zolc", "Żółć")).toBe(true);
    expect(found("ŻÓŁĆ", "zolc")).toBe(true);
    expect(found("ola vela", "Pilot", "Vela, Ola")).toBe(true);
    expect(found("pilot ola", "Pilot", "Vela, Ola")).toBe(true);
    expect(found("pilot kuba", "Pilot", "Vela, Ola")).toBe(false);
    expect(found("  ", "Pilot")).toBe(true);
    // Settings finds by other words' starts only.
    expect(foundAlso("nick", "Name", "nickname user")).toBe(true);
    expect(foundAlso("name", "Theme", "nickname")).toBe(false);
    expect(foundAt("zol", "To Żółć")).toBe(3);
  });

  it("B117. in Library and Projects", async () => {
    render(<VideosView videos={library("Żółta łódź", "Pilot")} />);
    await findRows();
    type("lodz zolta");
    expect(rows()).toHaveLength(1);
    cleanup();
    const d = playDesktop();
    d.projects.rows = [{ id: "a", name: "Święta", lengthMs: 1, editedMs: 1, state: "ready", percent: null }, { id: "b", name: "Pilot", lengthMs: 1, editedMs: 1, state: "ready", percent: null }];
    render(<App platform={d.platform} />);
    await screen.findByText("Święta");
    fireEvent.change(screen.getByLabelText("Search projects"), { target: { value: "swieta" } });
    expect(screen.getByText("Święta")).toBeTruthy();
    expect(screen.queryByText("Pilot")).toBeNull();
  });

  it("B124. empties when the list does", async () => {
    render(<VideosView videos={library("Pilot")} />);
    await findRows();
    type("pil");
    fireEvent.click(button("Delete Pilot"));
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" })); });
    await waitFor(() => expect(search().value).toBe(""));
    expect(search().disabled).toBe(true);
  });
});

describe("Library", () => {
  function app(videos: FakeVideos) {
    const d = playDesktop({ choice: "online" });
    const exporter = new FakeExport();
    d.projects.rows = [{ id: "a", name: "Pilot", lengthMs: 600_000, editedMs: 5, state: "ready", percent: null }];
    d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Bye" }] };
    d.takes.lines = { a: [{ id: "1", startMs: 0, endMs: 1000 }, { id: "2", startMs: 2000, endMs: 3000 }] };
    d.takes.recorded = ["1"];
    render(<App platform={{ ...d.platform, exporter, videos }} />);
    return { ...d, exporter };
  }
  async function result() {
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(button("Start recording").disabled).toBe(false));
    fireEvent.click(button("Start recording"));
    await waitFor(() => expect(button(/^Finish early/).disabled).toBe(false));
    fireEvent.click(button(/^Finish early/));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }));
    await screen.findByText("1.2 GB");
  }

  it("B118. keeps the search and the scroll position while another page is open", async () => {
    app(library("Pilot", "Muffin"));
    await open("Library");
    await findRows();
    type("muf");
    const area = () => document.querySelector<HTMLElement>(".scroll")!;
    area().scrollTop = 80;
    fireEvent.scroll(area());
    await open("Settings");
    await screen.findByLabelText("Name");
    await open("Library");
    await findRows();
    expect(search().value).toBe("muf");
    await waitFor(() => expect(area().scrollTop).toBe(80));
  });

  it("B111. an export that ends while Library is open is there", async () => {
    const videos = library("Muffin");
    const d = app(videos);
    await result();
    fireEvent.click(button("Export"));
    await open("Library");
    expect(await findRows()).toHaveLength(1);
    const pilot = video("Pilot", { dubbedMs: 9 });
    videos.rows = [pilot, ...videos.rows];
    videos.urls[pilot.folder] = "asset://first";
    await act(async () => { d.exporter.finish!(pilot.folder); });
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it("B87, B113. Result and Play follow videos that were moved", async () => {
    const videos = library("Muffin");
    const d = app(videos);
    await result();
    const [was, is] = ["C:\\V\\Pilot", "E:\\Dubs\\Pilot"];
    fireEvent.click(button("Export"));
    await act(async () => { d.exporter.finish!(was); });
    await openSettings("Storage");
    d.picker.nextFolder = "E:\\Dubs";
    await screen.findByText(videos.where);
    fireEvent.click(button("Change Library folder"));
    fireEvent.click(await screen.findByRole("button", { name: "Move videos" }));
    await waitFor(() => expect(videos.moving).toBeTruthy());
    videos.rows = [video("Pilot", { folder: is, dubbedMs: 9 })];
    videos.urls = { [is]: "asset://moved" };
    await act(async () => { videos.moving!.done(false, [[was, is]]); });
    await open("Result");
    await waitFor(() => expect(d.exporter.previewed.at(-1)).toBe(is));
    fireEvent.click(button(is));
    expect(d.exporter.shown).toEqual([is]);
    fireEvent.click(button(/^Notifications/));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Notifications" })).getByRole("button", { name: "Play" }));
    await waitFor(() => expect(title()).toBe("Pilot"));
  });

  it("B116. an old error goes away with the next thing you do", async () => {
    const videos = library("Pilot");
    videos.failShow = "gone";
    render(<VideosView videos={videos} />);
    await findRows();
    const pick = (name: string) => { fireEvent.click(button("More for Pilot")); fireEvent.click(screen.getByRole("menuitem", { name })); };
    pick("Reveal in File Explorer");
    await waitFor(() => expect(bar()).not.toBe(""));
    pick("Rename");
    expect(bar()).toBe("");
  });

  it("B122. Previous and Next go on from where a video was when it left the list", async () => {
    const videos = library("One", "Two", "Three", "Four");
    render(<VideosView videos={videos} />);
    await findRows();
    fireEvent.click(button("Play Two"));
    await waitFor(() => expect(title()).toBe("Two"));
    videos.rows = videos.rows.filter((v) => v.project !== "Two");
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(list(/^Previous/).disabled).toBe(false);
    fireEvent.click(list(/^Next/));
    await waitFor(() => expect(title()).toBe("Three"));
  });
});

describe("The player over Library", () => {
  const long = "A very long name ".repeat(12).trim();
  async function player(v = video("Pilot")) {
    const videos = library();
    const asks: string[] = [];
    videos.url = async (folder) => { asks.push(folder); return `asset://${asks.length}`; };
    const shown = render(<WatchDialog video={v} videos={videos} onClose={() => {}} />);
    await waitFor(() => expect(document.querySelector("video")).toBeTruthy());
    return { asks, again: (next: DubbedVideo) => shown.rerender(<WatchDialog video={next} videos={videos} onClose={() => {}} />) };
  }

  it("B119. its keys work with the keyboard on the dialog, where a click on the title puts it", async () => {
    await player();
    const box = screen.getByRole("dialog");
    expect(box.tabIndex).toBe(-1);
    box.focus();
    const v = document.querySelector("video")!;
    vi.mocked(v.play).mockClear();
    vi.mocked(v.pause).mockClear();
    fireEvent.keyDown(box, { key: " ", code: "Space" });
    expect(vi.mocked(v.play).mock.calls.length + vi.mocked(v.pause).mock.calls.length).toBe(1);
  });

  it("B120. a video that was exported again is loaded again", async () => {
    const p = await player();
    expect(p.asks).toHaveLength(1);
    p.again(video("Pilot", { dubbedMs: 2 }));
    await waitFor(() => expect(p.asks).toHaveLength(2));
  });

  it("B125. a long name is cut with an ellipsis, and the whole of it is its tooltip", async () => {
    await player(video(long));
    const h = screen.getByRole("dialog").querySelector("h2")!;
    expect(h.title).toBe(long);
    expect(h.firstElementChild!.className).toBe("cut");
  });
});

describe("The player's size", () => {
  // jsdom lays nothing out. Measured in Chromium: the title and the bar take 104px, the dialog leaves 108px around it.
  it("B121. leaves room for the title and the whole bar", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    const around = Number(css.match(/\n\.watch\{width:min\([^}]*100vh - (\d+)px\)\*16\/9/)![1]);
    expect(around).toBeGreaterThanOrEqual(212);
  });
});

describe("The Library folder moving", () => {
  it("B87. two moves in a row are both followed, also back", () => {
    let game!: ReturnType<typeof useExport>;
    function Game() { game = useExport({ exporter: new FakeExport(), notify: () => {}, shown: () => true }); return null; }
    render(<Game />);
    act(() => game.movedTo([["a/P", "b/P"]], ["a", "b"]));
    act(() => game.movedTo([["b/P", "c/P"]], ["b", "c"]));
    expect(game.now("a/P")).toBe("c/P");
    act(() => game.movedTo([["c/P", "a/P"]], ["c", "a"]));
    expect(["a/P", "b/P", "c/P"].map(game.now)).toEqual(["a/P", "a/P", "a/P"]);
  });
});

describe("Saving a project file", () => {
  it("B107. asks again with the ending, where a file typed without it is", async () => {
    const asked: string[] = [];
    const answers = ["/home/ola/Pilot", "/home/ola/Pilot.dubit"];
    vi.stubGlobal("__TAURI_INTERNALS__", {
      invoke: async (command: string, args: { path?: string; options?: { defaultPath: string } }) => {
        if (command === "project_file_name") return "Pilot.dubit";
        if (command === "project_file_there") return args.path!.endsWith(".dubit") ? null : `${args.path}.dubit`;
        if (command === "plugin:dialog|save") { asked.push(args.options!.defaultPath); return answers[asked.length - 1]; }
      },
    });
    expect(await tauriPlatform().picker!.saveProjectFile!("Pilot")).toBe("/home/ola/Pilot.dubit");
    expect(asked).toEqual(["Pilot.dubit", "/home/ola/Pilot.dubit"]);
  });
});
