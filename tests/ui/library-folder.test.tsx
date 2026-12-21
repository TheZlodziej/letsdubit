// DUB-59, Jakub, 20 Dec 19:13: "I want to be able to select library storage too"; 19:14: moving the dubbed videos along is offered.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop, FakeVideos } from "./fakes/platform";
import type { DubbedVideo } from "../../client/ui/src/ports";

afterEach(cleanup);
const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const VIDEO: DubbedVideo = { folder: "C:\\V\\Pilot", video: null, project: "Pilot", voices: [], lengthMs: 1000, dubbedMs: 1 };
/** The Library folder's own Change. */
const change = () => fireEvent.click(within(screen.getByText("Library folder").parentElement!).getByRole("button", { name: "Change" }));

async function open(rows: DubbedVideo[] = [VIDEO]) {
  const d = desktop();
  const videos = new FakeVideos();
  videos.rows = rows;
  d.picker.nextFolder = "E:\\Dubs";
  render(<App platform={{ ...d.platform, videos }} />);
  fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
  await screen.findByText(videos.where);
  return { d, videos, was: videos.where };
}

describe("Library folder in Settings (DUB-59)", () => {
  it("shows the Library folder under Storage, and Change opens the picker there", async () => {
    const { d, was } = await open([]);
    expect(within(screen.getByRole("region", { name: "Storage" })).getByText("Library folder")).toBeTruthy();
    change();
    await waitFor(() => expect(d.picker.folderAsks).toEqual([{ title: "Library folder", start: was }]));
    expect(await screen.findByText("E:\\Dubs")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("with dubbed videos it asks; Leave them only changes the folder", async () => {
    const { videos, was } = await open();
    change();
    expect(within(await screen.findByRole("alertdialog")).getByText(`1 dubbed video is in ${was}.`)).toBeTruthy();
    fireEvent.click(btn("Leave them"));
    expect(await screen.findByText("E:\\Dubs")).toBeTruthy();
    expect(videos.moving).toBeNull();
    expect(screen.getByText("Library folder changed")).toBeTruthy();
  });

  it("Move videos moves them with progress", async () => {
    const { videos } = await open([VIDEO, { ...VIDEO, folder: "C:\\V\\Ep2" }]);
    change();
    expect(within(await screen.findByRole("alertdialog")).getByText(/^2 dubbed videos are in /)).toBeTruthy();
    fireEvent.click(btn("Move videos"));
    await waitFor(() => expect(videos.moving?.path).toBe("E:\\Dubs"));
    act(() => videos.moving!.step(40));
    expect((screen.getByRole("progressbar", { name: "Moving videos" }) as HTMLProgressElement).value).toBe(40);
    await act(async () => videos.moving!.done());
    expect(screen.getByText("E:\\Dubs")).toBeTruthy();
    expect(screen.getByText("Videos moved")).toBeTruthy();
  });

  it("a move that fails says why in red and keeps the old folder", async () => {
    const { videos, was } = await open();
    change();
    fireEvent.click(await screen.findByRole("button", { name: "Move videos" }));
    await waitFor(() => expect(videos.moving).toBeTruthy());
    await act(async () => videos.moving!.fail("The disk is full"));
    expect(document.querySelector(".footer-error")!.textContent).toBe("Couldn't move the videos: The disk is full");
    expect(screen.getByText(was)).toBeTruthy();
  });

  it("Projects folder keeps its own words", async () => {
    const { d } = await open();
    fireEvent.click(within(screen.getByText("Projects folder").parentElement!).getByRole("button", { name: "Change" }));
    await waitFor(() => expect(d.picker.folderAsks).toEqual([{ title: "Projects folder", start: d.projects.where }]));
  });
});
