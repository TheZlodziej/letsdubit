// DUB-160: ten test findings on Result, Library and Projects, and sorting (Jakub, 26 Dec 02:21: "add sorting by date and
// title, the default should be date (from newest to oldet). Also apply this to projects table (except use edit date)").
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { cols } from "../../client/ui/src/features/projects/ProjectsView";
import type { DubbedVideo, Project } from "../../client/ui/src/ports";
import { ExportScreen } from "./fakes/exportScreen";
import { desktop, FakeExport, FakePlayer, FakeVideos } from "./fakes/platform";
import { ResultScreen } from "../../client/ui/src/features/result/ResultScreen";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const project = (id: string, name: string, editedMs: number): Project => ({ id, name, lengthMs: 30_000, editedMs, state: "ready", percent: null });
const video = (project: string, dubbedMs: number): DubbedVideo => ({ folder: `C:\\V\\${project} ${dubbedMs}`, video: `C:\\V\\${project} ${dubbedMs}\\a.mp4`, project, voices: ["Vela, Ola"], lengthMs: 1000, dubbedMs });
const names = () => [...document.querySelectorAll("[data-name]")].map((n) => n.textContent);
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
beforeEach(() => localStorage.clear());

async function projects() {
  const d = desktop();
  d.projects.rows = [project("b", "Bolt 10", 20), project("a", "bolt 2", 10), project("c", "Anna", 30)];
  render(<App platform={d.platform} />);
  await screen.findByText("Anna");
  return d;
}

async function library(rows: DubbedVideo[]) {
  const d = desktop();
  const videos = new FakeVideos();
  videos.rows = rows;
  render(<App platform={{ ...d.platform, videos }} />);
  fireEvent.click(await screen.findByRole("link", { name: "Library" }));
  await waitFor(() => expect(names().length).toBe(rows.length));
  return videos;
}

describe("Result after an export", () => {
  const exportIt = async () => {
    const exporter = new FakeExport();
    exporter.previewOf = "asset://dubbed.mp4";
    render(<ExportScreen project="p" exporter={exporter} />);
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    return { exporter, run: async () => {
      fireEvent.click(button("Export"));
      await waitFor(() => expect(exporter.finish).toBeTruthy());
      await act(async () => exporter.finish!("D:\\Dubs\\Pilot"));
      await waitFor(() => expect(button("Export").disabled).toBe(false));
    } };
  };
  const stage = () => screen.getByRole("main", { name: "Dubbed video" }).textContent;

  it("181: without Dubbed video it says so, not \"Not exported yet\"", async () => {
    const { run } = await exportIt();
    expect(stage()).toBe("Press Export to make the dubbed video.");
    fireEvent.click(screen.getByRole("checkbox", { name: /Voice lines/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Dubbed video/ }));
    await run();
    expect(stage()).toBe("Successfully exported without a video.");
  });

  it("181: a player reads the same instead of an empty area", async () => {
    const player = new FakePlayer();
    player.files = { video: null, subtitles: "", zip: { name: "Pilot.zip", size: 10 } };
    render(<ResultScreen view={{ ...player.view, status: "joined", result: { got: 1, of: 1 } }} player={player} onLobby={() => {}} />);
    await waitFor(() => expect(stage()).toBe("The host exported this game without a video."));
  });

  it("68: Export is the bright button only until it's done", async () => {
    const { run } = await exportIt();
    expect(button("Export").className).toBe("btn pri");
    await run();
    expect(button("Export").className).toBe("btn");
  });
});

describe("107: sorting", () => {
  it("Projects: last edited first; a press on Name sorts A to Z, another Z to A", async () => {
    await projects();
    expect(names()).toEqual(["Anna", "Bolt 10", "bolt 2"]);
    fireEvent.click(button("Name"));
    expect(names()).toEqual(["Anna", "bolt 2", "Bolt 10"]);
    fireEvent.click(button("Name, A to Z"));
    expect(names()).toEqual(["Bolt 10", "bolt 2", "Anna"]);
    fireEvent.click(button("Edited"));
    expect(names()).toEqual(["Anna", "Bolt 10", "bolt 2"]);
    fireEvent.click(button("Edited, newest first"));
    expect(names()).toEqual(["bolt 2", "Bolt 10", "Anna"]);
  });

  it("only the name and the date sort", async () => {
    await projects();
    expect(within(document.querySelector<HTMLElement>(".th")!).getAllByRole("button").map((b) => b.textContent)).toEqual(["Name", "Edited"]);
  });

  it("Library: last saved first, also among videos with the same name; Next follows the order", async () => {
    const videos = await library([video("Pilot", 1), video("Pilot", 3), video("Anna", 2)]);
    const folders = () => [...document.querySelectorAll(".tr .c-mid:nth-child(5)")].length;
    expect(folders()).toBe(3);
    expect(names()).toEqual(["Pilot", "Anna", "Pilot"]);
    fireEvent.click(button("Name"));
    expect(names()).toEqual(["Anna", "Pilot", "Pilot"]);
    const asked: string[] = [];
    videos.url = async (f) => { asked.push(f); return `asset://${f}`; };
    fireEvent.click(button("Play Anna"));
    fireEvent.click(await screen.findByRole("button", { name: "Next video" }));
    await waitFor(() => expect(asked.at(-1)).toBe("C:\\V\\Pilot 3"));
  });

  it("the order is kept, for each table by itself", async () => {
    await projects();
    fireEvent.click(button("Name"));
    cleanup();
    await projects();
    expect(button("Name, A to Z")).toBeTruthy();
    cleanup();
    await library([video("Anna", 1), video("Pilot", 2)]);
    expect(button("Saved, newest first")).toBeTruthy();
  });
});

describe("Library", () => {
  it("185: Reveal in File Explorer says when the folder is gone", async () => {
    const videos = await library([video("Pilot", 1)]);
    videos.failShow = "@not_found";
    fireEvent.click(button("More for Pilot"));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Reveal in File Explorer" }));
    expect(await screen.findByText("Failed to show the folder because a file or folder is missing.")).toBeTruthy();
  });
});

describe("83: a search without a match says so", () => {
  const search = (label: string) => fireEvent.change(screen.getByRole("searchbox", { name: label }), { target: { value: " zzz " } });
  it("in Projects", async () => { await projects(); search("Search projects"); expect(screen.getByText("No projects with “zzz”")).toBeTruthy(); });
  it("in Library", async () => { await library([video("Pilot", 1)]); search("Search library"); expect(screen.getByText("No videos with “zzz”")).toBeTruthy(); });
  it("in Lines", async () => {
    const d = desktop();
    d.projects.rows = [project("a", "Anna", 1)];
    d.projects.scripts.a = { characters: [], lines: [{ id: "1", character: null, startMs: 0, endMs: 1000, text: "Hi" }] };
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit Anna" }));
    await screen.findByRole("option", { name: /Hi/ });
    search("Search lines");
    expect(screen.getByText("No lines with “zzz”")).toBeTruthy();
  });
});

describe("The Name column in Projects", () => {
  it("96: its edge is drawn, and the other columns have room to give it", () => {
    expect(css).toMatch(/\.col-resize\{[^}]*background:linear-gradient\(var\(--strong\)/);
    const share = (name: number | null) => cols(name).gridTemplateColumns.match(/[\d.]+fr/g)!.length;
    expect(share(null)).toBe(6);
    // Once it has a width, only the others stretch.
    expect(share(500)).toBe(5);
  });

  it("172: dragging it can't select the titles, which broke the next drag", () => {
    expect(css).toMatch(/\.th\{[^}]*-webkit-user-select:none;user-select:none/);
  });
});

describe("167: Back and Forward skip a deleted project's editor", () => {
  const h1 = (name: string) => screen.findByRole("heading", { level: 1, name });
  const editThenDelete = async () => {
    const d = await projects();
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit Anna" }));
    await waitFor(() => expect(document.querySelector(".titlebar-title")!.textContent).toBe("Anna"));
    return d;
  };
  const remove = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Delete Anna" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete project" }));
    await waitFor(() => expect(names()).not.toContain("Anna"));
  };

  it("Forward has nowhere to go", async () => {
    await editThenDelete();
    fireEvent.click(button("Back"));
    await waitFor(() => expect(button("Forward").title).toBe("Forward to Anna"));
    await remove();
    await waitFor(() => expect(button("Forward").disabled).toBe(true));
  });

  it("Back goes past it, also with the mouse's button", async () => {
    await editThenDelete();
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    await remove();
    await waitFor(() => expect(button("Back").title).toBe("Back to Settings"));
    act(() => history.back());
    await h1("Settings");
    await waitFor(() => expect(button("Forward").title).toBe("Forward to Projects"));
    fireEvent.click(button("Forward"));
    await h1("Projects");
    expect(names()).toEqual(["Bolt 10", "bolt 2"]);
  });
});
