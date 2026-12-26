// DUB-177. Jakub, 26 Dec: "It should be grayed out new project dialog and on it, there should be download models with a
// nice UI", "That overlay should be reused across every component that needs the model", "this should be integrated into
// the new project dialog and should cover it fully" and "make the progress more consistent with the rest of the app".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { ExportScreen } from "./fakes/exportScreen";
import { desktop, FakeExport, FakeSpeech } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const pilot: Project = { id: "p", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state: "ready", percent: null };
const cover = () => screen.queryByRole("alertdialog", { name: "Download the models" });
const press = (name: string) => fireEvent.click(within(cover()!).getByRole("button", { name }));
const covered = async () => { await waitFor(() => expect(cover()).toBeTruthy()); return cover()!; };

async function projects(row: Partial<Project> = {}, models = false) {
  const d = desktop();
  d.projects.rows = [{ ...pilot, ...row }];
  if (!models) d.speech.none();
  render(<App platform={d.platform} />);
  await screen.findByText("Pilot", { selector: "[data-name]" });
  // The list has asked whether the models are here.
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  return d;
}
async function regenerate(what: string) {
  fireEvent.click(screen.getByRole("button", { name: "More for Pilot" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Regenerate" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: what }));
}
const places: [string, string, () => Promise<ReturnType<typeof desktop>>][] = [
  ["New project", "A new project needs the models. They take 910 MB.", async () => { const d = await projects(); fireEvent.click(screen.getByRole("button", { name: "New project" })); return d; }],
  ["the line editor", "Editing lines needs the models. They take 910 MB.", async () => { const d = await projects(); fireEvent.click(screen.getByRole("button", { name: "Edit Pilot" })); return d; }],
  ["Regenerate, Characters and lines", "Regenerating needs the models. They take 910 MB.", async () => { const d = await projects(); await regenerate("Characters and lines"); return d; }],
  ["Regenerate, Voices", "Regenerating needs the models. They take 910 MB.", async () => { const d = await projects(); await regenerate("Voices"); return d; }],
  ["Try again", "This project needs the models. They take 910 MB.", async () => { const d = await projects({ state: "unfinished", error: "Stopped" }); fireEvent.click(screen.getByRole("button", { name: "Try again Pilot" })); return d; }],
];

describe("the same download over everything that needs the models", () => {
  it.each(places)("%s: before, during and after a failed download", async (_, why, open) => {
    const d = await open();
    const box = await covered();
    expect(box.className).toBe("models-over");
    expect(await within(box).findByText(why)).toBeTruthy();
    press("Download models");
    act(() => d.speech.step(42));
    expect(within(box).getByRole("heading").textContent).toBe("Downloading the models");
    // The app's bar with the percentage beside it, as on Result, and its red Stop.
    const bar = within(box).getByRole("progressbar") as HTMLProgressElement;
    expect(bar.value).toBe(42);
    expect(bar.parentElement!.className).toBe("bar-row");
    expect(bar.nextElementSibling!.textContent).toBe("42%");
    expect(within(box).getByRole("button", { name: "Stop the download" }).className).toBe("btn danger");
    await act(async () => d.speech.fail("@no_server"));
    expect(within(box).getByRole("heading").textContent).toBe("The download stopped");
    expect(within(box).getByRole("alert").textContent).toBe("Failed to download the models because the server can't be reached (check your internet connection).");
    press("Try again");
    expect(d.speech.downloads).toBe(2);
    await act(async () => d.speech.finish());
    await waitFor(() => expect(cover()).toBeNull());
  });

  it("is grey to every edge, with no box of its own, and nothing moves in it (stylesheet rules)", () => {
    expect(css).toMatch(/:has\(>\.models-over\)>:not\(\.models-over,\.dialog-top\)[^{]*\{filter:grayscale\(1\);opacity:/);
    expect(css).toMatch(/\.models-over\{position:absolute;inset:0;/);
    expect(css).not.toMatch(/\.models-(over|get)\{[^}]*(border:|box-shadow)/);
    expect(css).toMatch(/\.models-why\{[^}]*height:20px/);
  });
});

describe("what was asked for goes on once the models are here", () => {
  it("the voices are made, and not before", async () => {
    const d = await projects();
    await regenerate("Voices");
    await covered();
    expect(d.projects.madeVoices).toEqual([]);
    press("Download models");
    await act(async () => d.speech.finish());
    await waitFor(() => expect(d.projects.madeVoices).toEqual(["p"]));
  });

  it("an unfinished project is tried again, once", async () => {
    const d = await projects({ state: "unfinished", error: "Stopped" });
    fireEvent.click(screen.getByRole("button", { name: "Try again Pilot" }));
    await covered();
    expect(d.projects.retried).toEqual([]);
    press("Download models");
    await act(async () => d.speech.finish());
    await waitFor(() => expect(d.projects.retried).toEqual(["p"]));
  });

  it.each(["Cancel", "Escape"])("after %s it isn't, though the download goes on", async (how) => {
    const d = await projects({ state: "unfinished", error: "Stopped" });
    fireEvent.click(screen.getByRole("button", { name: "Try again Pilot" }));
    await covered();
    press("Download models");
    act(() => d.speech.step(42));
    if (how === "Cancel") press("Cancel"); else fireEvent.keyDown(document.body, { key: "Escape" });
    expect(cover()).toBeNull();
    expect(d.speech.stopped).toBe(0);
    await waitFor(() => expect(document.querySelector(".footer")!.textContent).toContain("Downloading the models, 42%"));
    await act(async () => d.speech.finish());
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(d.projects.retried).toEqual([]);
  });

  it("Regenerate can't be pressed under the download, and can after it", async () => {
    const d = await projects();
    await regenerate("Characters and lines");
    const dialog = await screen.findByRole("dialog", { name: "Regenerate the lines of “Pilot”" });
    await covered();
    expect(dialog.contains(cover())).toBe(true);
    expect(dialog.querySelector(".dialog-actions")!.hasAttribute("inert")).toBe(true);
    press("Download models");
    await act(async () => d.speech.finish());
    await waitFor(() => expect(cover()).toBeNull());
    expect(dialog.querySelector("[inert]")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Regenerate lines" }));
    await waitFor(() => expect(d.projects.foundAgain).toHaveLength(1));
  });

  it("with the models here nothing is covered", async () => {
    const d = await projects({}, true);
    await regenerate("Voices");
    expect(cover()).toBeNull();
    await waitFor(() => expect(d.projects.madeVoices).toEqual(["p"]));
  });
});

describe("Export, Original voices", () => {
  it("works without the models, downloads them there, and then has no level slider", async () => {
    const exporter = new FakeExport();
    const speech = new FakeSpeech();
    speech.none();
    render(<main><ExportScreen project="a" exporter={exporter} speech={speech} /></main>);
    await screen.findByLabelText("Original voices");
    expect(cover()).toBeNull();
    const open = () => fireEvent.click(screen.getByRole("button", { name: "Download models" }));
    open();
    press("Cancel");
    expect(cover()).toBeNull();
    open();
    expect(await within(cover()!).findByText("Splitting voices from music needs the models. They take 910 MB.")).toBeTruthy();
    press("Download models");
    exporter.infoOf.split = true;
    await act(async () => speech.finish());
    await waitFor(() => expect(cover()).toBeNull());
    await waitFor(() => expect(screen.queryByLabelText("Original voices")).toBeNull());
  });
});
