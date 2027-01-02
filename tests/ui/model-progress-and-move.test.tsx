// Jakub, 19 Dec 22:13: "when downloading a model, I'd like to see some progress (both in wizard as well as in settings).
// Right now it is buggy and shows progress only in settings and on wrong model too and in wizard it doesnt show anything at
// all" and "When changing the storage to a different one, I'd like to be able to move all current files to new location too
// if there were any".
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop, FakeMic, JAKUB } from "./fakes/platform";
import { openSettings } from "./fakes/settings";

afterEach(cleanup);
const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const settings = (section: "Models" | "Storage") => openSettings(section);
/** The models with a progress bar, and what it says. */
const progress = () => [...document.querySelectorAll<HTMLElement>("[data-model]")]
  .filter((m) => m.querySelector("progress"))
  .map((m) => [m.dataset.model, m.querySelector("[data-percent]")!.textContent]);

const css = readFileSync("client/ui/src/components/app.css", "utf8");

describe("Model download progress", () => {
  it("the bar takes the room its row leaves, and the wizard is as wide as Settings' own rows need", () => {
    expect(css).toMatch(/\.model>progress\{flex:1\}/);
    expect(css).toMatch(/\.setup-card\{[^}]*width:min\(760px,100%\)/);
  });

  // There is one set of models since 20 Dec 18:12 (Jakub: "we just press download and it should download all of
  // them"), so the progress is on its one row.
  it("Settings: on the models' row, with Remove once it's done", async () => {
    const d = desktop();
    d.speech.none();
    render(<App platform={d.platform} />);
    await settings("Models");
    fireEvent.click(await screen.findByRole("button", { name: "Download models" }));
    await waitFor(() => expect(progress()).toEqual([["models", "0%"]]));
    act(() => d.speech.step(35));
    expect(progress()).toEqual([["models", "35%"]]);
    await act(async () => d.speech.finish());
    expect(await screen.findByRole("button", { name: "Remove models" })).toBeTruthy();
    expect(progress()).toEqual([]);
  });

  it("the wizard; and in Settings after Finish", async () => {
    const d = desktop(null);
    d.speech.none();
    render(<App platform={{ ...d.platform, mic: new FakeMic() }} />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Jakub" } });
    for (let i = 0; i < 4; i++) fireEvent.click(btn("Next"));
    fireEvent.click(await screen.findByRole("button", { name: "Download models" }));
    // In its bar, where it always shows (DUB-222).
    await waitFor(() => expect(screen.getByText("Downloading models 0%")).toBeTruthy());
    act(() => d.speech.step(12));
    expect(screen.getByText("Downloading models 12%")).toBeTruthy();
    // Away from the step and back.
    fireEvent.click(btn("Back"));
    expect(screen.queryByText("Downloading models 12%")).toBeNull();
    fireEvent.click(btn("Next"));
    expect(screen.getByText("Downloading models 12%")).toBeTruthy();
    fireEvent.click(btn("Finish"));
    await settings("Models");
    await waitFor(() => expect(progress()).toEqual([["models", "12%"]]));
    expect(d.speech.downloads).toBe(1);
  });
});

describe("Changing the projects folder", () => {
  it("a long folder path wraps inside the dialog", () => {
    expect(css).toMatch(/\.dialog-p\{overflow-wrap:anywhere/);
  });

  const PROJECT = { id: "a", name: "Pilot", lengthMs: 1000, editedMs: 1, state: "ready" as const, percent: null };
  const open = async (projects = [PROJECT, { ...PROJECT, id: "b" }]) => {
    const d = desktop(JAKUB);
    d.projects.rows = projects;
    render(<App platform={d.platform} />);
    await settings("Storage");
    const was = d.projects.where;
    await screen.findByText(was);
    fireEvent.click(btn("Change Projects folder"));
    return { d, was };
  };
  const bar = () => document.querySelector(".footer-status")!.textContent;

  it("asks to move the projects there are, shows how far it is, and uses the new folder", async () => {
    const { d, was } = await open();
    const ask = within(await screen.findByRole("alertdialog", { name: "Move your projects too?" }));
    expect(ask.getByText(`2 projects are in ${was}. If you leave them, Projects won't show them until you pick that folder again.`)).toBeTruthy();
    expect(d.projects.where).toBe(was);
    fireEvent.click(ask.getByRole("button", { name: "Move projects" }));
    const moving = await screen.findByRole("dialog", { name: "Moving projects" });
    expect(d.projects.moving!.path).toBe("D:\\Dubbing");
    act(() => d.projects.moving!.step(40));
    expect((within(moving).getByRole("progressbar") as HTMLProgressElement).value).toBe(40);
    expect(moving.textContent).toContain("40%");
    await act(async () => d.projects.moving!.done());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("D:\\Dubbing")).toBeTruthy();
    expect(bar()).toBe("Projects successfully moved.");
  });

  it("can leave them where they are", async () => {
    const { d } = await open();
    fireEvent.click(await screen.findByRole("button", { name: "Leave them" }));
    expect(await screen.findByText("D:\\Dubbing")).toBeTruthy();
    expect(d.projects.moving).toBeNull();
    expect(bar()).toBe("Projects folder successfully changed.");
  });

  it("Escape keeps the old folder", async () => {
    const { d, was } = await open();
    await screen.findByRole("alertdialog");
    // It listens for keys once it has the focus.
    await waitFor(() => expect(document.activeElement).toBe(btn("Move projects")));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.projects.where).toBe(was);
  });

  it("with no projects it just changes", async () => {
    await open([]);
    expect(await screen.findByText("D:\\Dubbing")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("the same folder again asks nothing", async () => {
    const d = desktop(JAKUB);
    d.projects.rows = [PROJECT];
    d.picker.nextFolder = d.projects.where;
    render(<App platform={d.platform} />);
    await settings("Storage");
    await screen.findByText(d.projects.where);
    fireEvent.click(btn("Change Projects folder"));
    await act(async () => {});
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("a move that fails says why in red and keeps the old folder", async () => {
    const { d, was } = await open([PROJECT]);
    expect(within(await screen.findByRole("alertdialog")).getByText(`1 project is in ${was}. If you leave it, Projects won't show it until you pick that folder again.`)).toBeTruthy();
    fireEvent.click(btn("Move projects"));
    await waitFor(() => expect(d.projects.moving).toBeTruthy());
    await act(async () => d.projects.moving!.fail("@disk_full"));
    expect(document.querySelector(".footer-error")!.textContent).toBe("Failed to move the projects because your disk is full.");
    expect(screen.getByText(was)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says when some old files couldn't be deleted", async () => {
    const { d, was } = await open();
    fireEvent.click(await screen.findByRole("button", { name: "Move projects" }));
    await waitFor(() => expect(d.projects.moving).toBeTruthy());
    await act(async () => d.projects.moving!.done(true));
    expect(document.querySelector(".footer-error")!.textContent).toBe(`Projects successfully moved. Some old files are still in ${was}.`);
  });
});
