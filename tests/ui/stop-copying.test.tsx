// Jakub, 21 Dec 19:48: "allow stopping when copying files" (DUB-68).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { DubbedVideo } from "../../client/ui/src/ports";
import { desktop, FakeVideos, JAKUB } from "./fakes/platform";
import { openSettings } from "./fakes/settings";

afterEach(cleanup);

describe("A project that says Copying files…", () => {
  const open = async () => {
    const d = desktop();
    d.projects.rows = [{ id: "y", name: "Trailer", lengthMs: null, editedMs: 1, state: "copying", percent: 12 }];
    render(<App platform={d.platform} />);
    await screen.findByText("Copying files…");
    return d;
  };

  it("can be stopped from its row, then deleted", async () => {
    const d = await open();
    fireEvent.click(screen.getByRole("button", { name: "Stop Trailer" }));
    await waitFor(() => expect(d.projects.stopped).toEqual(["y"]));
    expect(await screen.findByText("Unfinished, try again")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Delete Trailer" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("can be stopped from its menu, and says Stopping… until it has", async () => {
    const d = await open();
    d.projects.stop = async (id: string) => { d.projects.stopped.push(id); };
    fireEvent.click(screen.getByRole("button", { name: "More for Trailer" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Stop" }));
    await waitFor(() => expect(d.projects.stopped).toEqual(["y"]));
    expect(await screen.findByText("Stopping…")).toBeTruthy();
    // The copy's last progress may still come after the press.
    act(() => void d.projects.update("y", { percent: 13 }));
    expect(screen.getByText("Stopping…")).toBeTruthy();
  });
});

const VIDEO: DubbedVideo = { folder: "C:\\old\\Night bus", video: null, project: "Night bus", atMs: 1 } as unknown as DubbedVideo;

describe.each([
  { label: "Projects folder", move: "Move projects", moving: "Moving projects", things: "your projects are" },
  { label: "Library folder", move: "Move videos", moving: "Moving videos", things: "your dubbed videos are" },
])("$moving", ({ label, move, moving, things }) => {
  const open = async () => {
    const d = desktop(JAKUB);
    const videos = new FakeVideos();
    videos.rows = [VIDEO];
    d.projects.rows = [{ id: "a", name: "Pilot", lengthMs: 1000, editedMs: 1, state: "ready", percent: null }];
    render(<App platform={{ ...d.platform, videos }} />);
    await openSettings("Storage");
    const store = label === "Projects folder" ? d.projects : videos;
    const was = store.where;
    await screen.findByText(was);
    fireEvent.click(screen.getByRole("button", { name: `Change ${label}` }));
    fireEvent.click(await screen.findByRole("button", { name: move }));
    const dialog = await screen.findByRole("dialog", { name: moving });
    return { store, was, dialog };
  };

  it("Stop stops the copy, and the old folder stays", async () => {
    const { store, was, dialog } = await open();
    act(() => store.moving!.step(40));
    expect(store.moving!.stop.aborted).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Stop" }));
    expect(store.moving!.stop.aborted).toBe(true);
    expect((within(dialog).getByRole("button", { name: "Stopping…" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => store.moving!.fail("Stopped"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(was)).toBeTruthy();
    // Asked for, so not an error.
    expect(document.querySelector(".footer-status")!.textContent).toBe(`Moving was stopped, so ${things} still in ${was.endsWith("!") ? was : `${was}.`}`);
    expect(document.querySelector(".footer-error")).toBeNull();
  });

  it("Stop is off once everything is copied, and on again for the next move", async () => {
    const { store, dialog } = await open();
    act(() => store.moving!.step(100));
    expect((within(dialog).getByRole("button", { name: "Stop" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => store.moving!.fail("@disk_full"));
    fireEvent.click(screen.getByRole("button", { name: `Change ${label}` }));
    fireEvent.click(await screen.findByRole("button", { name: move }));
    const again = await screen.findByRole("dialog", { name: moving });
    expect((within(again).getByRole("button", { name: "Stop" }) as HTMLButtonElement).disabled).toBe(false);
    expect(store.moving!.stop.aborted).toBe(false);
  });
});
