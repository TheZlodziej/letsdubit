// DUB-173. Jakub, 26 Dec 14:22: "When adding a project with no models there should be an overlay on that dialog telling
// people to download the project. We do not want to allow project creation without the models. […] It should not move to
// settings but instead start download inplace. the user should be able to change the screen and once it downloads it
// should move him to new project dialog again (notification button)".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop, FakeSpeech } from "./fakes/platform";
import { openSettings } from "./fakes/settings";

type Desktop = ReturnType<typeof desktop>;
const VIDEO = "C:\\videos\\Pilot.mp4";
const newProject = () => screen.queryByRole("dialog", { name: "New project" });
const cover = () => screen.queryByRole("alertdialog", { name: "Download the models" });
const create = () => within(newProject()!).getByRole("button", { name: "Create project" }) as HTMLButtonElement;
const page = (name: string) => fireEvent.click(screen.getByRole("link", { name }));
/** The buttons of the notifications on the screen that open New project again. */
const back = () => [...document.querySelectorAll(".pops button")].filter((b) => b.textContent === "New project") as HTMLElement[];

async function start(before: (d: Desktop) => void = (d) => d.speech.none()) {
  const d = desktop();
  before(d);
  render(<App platform={d.platform} />);
  await screen.findByRole("heading", { name: "Projects" });
  return d;
}
/** New project with a video dropped on Projects, covered. */
async function dropped(before?: (d: Desktop) => void) {
  const d = await start(before);
  await waitFor(() => expect(d.picker.drags).toHaveLength(1));
  await act(async () => d.picker.drag({ kind: "drop", paths: [VIDEO] }));
  await waitFor(() => expect(cover()).toBeTruthy());
  return d;
}
const download = async () => fireEvent.click(await within(cover()!).findByRole("button", { name: "Download models" }));

describe("New project without the models", () => {
  it("is covered by the download, and nothing can be created, also with the lines not found", async () => {
    const d = await dropped();
    expect(newProject()!.contains(cover())).toBe(true);
    expect(await within(cover()!).findByText("A new project needs the models. They take 910 MB.")).toBeTruthy();
    // Nothing under it takes clicks or keys.
    for (const part of [".dialog-body", ".dialog-actions"]) expect(newProject()!.querySelector(`:scope>${part}`)!.hasAttribute("inert")).toBe(true);
    await within(newProject()!).findByLabelText("From");
    fireEvent.click(within(newProject()!).getByLabelText("Find the characters and lines automatically"));
    expect(create().disabled).toBe(true);
    expect(d.speech.downloads).toBe(0);
  });

  it("downloads in place, and then the cover goes and the dropped video is there", async () => {
    const d = await dropped();
    await download();
    act(() => d.speech.step(55));
    expect((within(cover()!).getByRole("progressbar", { name: "Downloading the models" }) as HTMLProgressElement).value).toBe(55);
    await act(async () => d.speech.finish());
    await waitFor(() => expect(cover()).toBeNull());
    expect((within(newProject()!).getByLabelText("Name") as HTMLInputElement).placeholder).toBe("Pilot");
    expect(newProject()!.querySelector("[inert]")).toBeNull();
    await waitFor(() => expect(create().disabled).toBe(false));
    expect(back()).toEqual([]);
  });

  it("asks only for the ones that are missing", async () => {
    await dropped((d) => { d.speech.ready = false; d.speech.missing = [FakeSpeech.FILES[4]]; d.speech.left = 232_495_744; });
    expect(await within(cover()!).findByText("A new project needs the models. They take 232 MB.")).toBeTruthy();
  });

  it("joins a download that Settings started", async () => {
    const d = await start();
    void d.speech.download(() => {});
    act(() => d.speech.step(40));
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    await waitFor(() => expect(cover()).toBeTruthy());
    expect((await within(cover()!).findByRole("progressbar", { name: "Downloading the models" }) as HTMLProgressElement).value).toBe(40);
    expect(d.speech.downloads).toBe(1);
    await act(async () => d.speech.finish());
    await waitFor(() => expect(cover()).toBeNull());
  });

  it("a failed download says why and can be tried again; a stopped one says nothing", async () => {
    const d = await dropped();
    await download();
    await act(async () => d.speech.fail("@no_server"));
    expect((await within(cover()!).findByRole("alert")).textContent).toBe("Failed to download the models because the server can't be reached (check your internet connection).");
    expect(within(cover()!).getByRole("heading", { name: "The download stopped" })).toBeTruthy();
    fireEvent.click(within(cover()!).getByRole("button", { name: "Try again" }));
    fireEvent.click(await within(cover()!).findByRole("button", { name: "Stop the download" }));
    await within(cover()!).findByRole("button", { name: "Download models" });
    expect(within(cover()!).queryByRole("alert")).toBeNull();
    expect(create().disabled).toBe(true);
  });

  it("a project file is still imported", async () => {
    const d = await start();
    await waitFor(() => expect(d.picker.drags).toHaveLength(1));
    await act(async () => d.picker.drag({ kind: "drop", paths: ["D:\\Pilot.dubit"] }));
    expect(d.projects.imported).toEqual(["D:\\Pilot.dubit"]);
    expect(newProject()).toBeNull();
    await act(async () => d.projects.pending!.done());
  });
});

describe("Another page while the models download", () => {
  it.each(["Library", "Settings"])("%s: a notification says when they're here, and its button opens New project as it was", async (name) => {
    const d = await dropped();
    await download();
    page(name);
    expect(newProject()).toBeNull();
    await act(async () => d.speech.finish());
    // It moves nobody by itself.
    expect(newProject()).toBeNull();
    await waitFor(() => expect(back()).toHaveLength(1));
    fireEvent.click(back()[0]);
    await waitFor(() => expect(newProject()).toBeTruthy());
    expect(cover()).toBeNull();
    await within(newProject()!).findByLabelText("From");
    expect((within(newProject()!).getByLabelText("Name") as HTMLInputElement).placeholder).toBe("Pilot");
    await waitFor(() => expect(create().disabled).toBe(false));
  });

  it("closed on Projects, it comes back the same way", async () => {
    const d = await dropped();
    await download();
    fireEvent.click(within(newProject()!).getByRole("button", { name: "Close" }));
    expect(newProject()).toBeNull();
    await act(async () => d.speech.finish());
    await waitFor(() => expect(back()).toHaveLength(1));
    fireEvent.click(back()[0]);
    await waitFor(() => expect(newProject()).toBeTruthy());
    expect(await within(newProject()!).findByLabelText("From")).toBeTruthy();
  });

  it("a failed download leads back there too", async () => {
    const d = await dropped();
    await download();
    page("Library");
    await act(async () => d.speech.fail("@no_server"));
    await waitFor(() => expect(back()).toHaveLength(1));
    fireEvent.click(back()[0]);
    await waitFor(() => expect(cover()).toBeTruthy());
    expect(await within(cover()!).findByRole("button", { name: "Download models" })).toBeTruthy();
  });

  it("what was picked and typed stays, and goes once New project is closed", async () => {
    const d = await dropped();
    await download();
    await act(async () => d.speech.finish());
    await waitFor(() => expect(cover()).toBeNull());
    fireEvent.change(within(newProject()!).getByLabelText("Name"), { target: { value: "My dub" } });
    fireEvent.click(within(newProject()!).getByLabelText("Find the characters and lines automatically"));
    page("Library");
    page("Projects");
    await waitFor(() => expect(newProject()).toBeTruthy());
    expect((within(newProject()!).getByLabelText("Name") as HTMLInputElement).value).toBe("My dub");
    expect((within(newProject()!).getByLabelText("Find the characters and lines automatically") as HTMLInputElement).checked).toBe(false);
    expect(within(newProject()!).getByLabelText("From")).toBeTruthy();
    fireEvent.click(within(newProject()!).getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    expect((within(newProject()!).getByLabelText("Name") as HTMLInputElement).value).toBe("");
    expect(within(newProject()!).getByText("Drop a video here")).toBeTruthy();
  });

  // CI on the Mac, 26 Dec: now and then the old name was back. The draft was kept a moment after the screen had changed,
  // so a Cancel in between forgot it too early.
  it("Cancel right after the dialog changed forgets it too", async () => {
    const d = await start(() => {});
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    await waitFor(() => expect(d.picker.drags.length).toBeGreaterThan(1));
    fireEvent.change(within(newProject()!).getByLabelText("Name"), { target: { value: "My dub" } });
    const closed = new Promise<void>((done) => {
      // Runs as soon as the change is on the screen.
      const seen = new MutationObserver(() => { seen.disconnect(); within(newProject()!).getByRole("button", { name: "Cancel" }).click(); done(); });
      seen.observe(newProject()!, { subtree: true, childList: true, attributes: true });
    });
    // Not in act(), which would finish what React does after the screen has changed.
    d.picker.drag({ kind: "over" });
    await closed;
    await waitFor(() => expect(newProject()).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    expect((within(newProject()!).getByLabelText("Name") as HTMLInputElement).value).toBe("");
  });

  it.each(["Discard changes", "Save"])("with unsaved Settings the button asks first, and after %s New project is as it was", async (answer) => {
    const d = await dropped();
    fireEvent.change(within(newProject()!).getByLabelText("Name"), { target: { value: "My dub" } });
    await download();
    page("Settings");
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Kuba" } });
    await act(async () => d.speech.finish());
    await waitFor(() => expect(back()).toHaveLength(1));
    fireEvent.click(back()[0]);
    const asked = await screen.findByRole("alertdialog", { name: "Leave without saving?" });
    expect(newProject()).toBeNull();
    fireEvent.click(within(asked).getByRole("button", { name: answer }));
    await waitFor(() => expect(newProject()).toBeTruthy());
    expect((within(newProject()!).getByLabelText("Name") as HTMLInputElement).value).toBe("My dub");
    expect(await within(newProject()!).findByLabelText("From")).toBeTruthy();
    await waitFor(() => expect(create().disabled).toBe(false));
  });

  it("without New project the notification leads to Settings, as before", async () => {
    const d = await start();
    fireEvent.click(await within(await openSettings("Models")).findByRole("button", { name: "Download models" }));
    page("Library");
    await act(async () => d.speech.finish());
    await waitFor(() => expect([...document.querySelectorAll(".pops .btn")].map((b) => b.textContent)).toEqual(["Settings"]));
  });
});

it("the cover is over New project alone (stylesheet rule)", () => {
  const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
  expect(css).toMatch(/\.dialog:has\(>\.models-over\)\{position:relative\}/);
});
