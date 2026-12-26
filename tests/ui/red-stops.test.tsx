// Jakub, 26 Dec: Stop "should be daner/red button (because it's not desired action)", and "yeah" to the same for making a
// project, downloading the models and moving a folder (DUB-180).
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { SpeechModel } from "../../client/ui/src/features/speech/SpeechModel";
import { desktop, FakeSpeech, JAKUB } from "./fakes/platform";
import { openSettings } from "./fakes/settings";

afterEach(cleanup);

it("making a project: on its row and in its menu, where Delete stays alone after the divider", async () => {
  const d = desktop();
  d.projects.rows = [{ id: "y", name: "Trailer", lengthMs: null, editedMs: 1, state: "copying", percent: 12 }];
  render(<App platform={d.platform} />);
  expect((await screen.findByRole("button", { name: "Stop Trailer" })).className).toBe("tp danger");
  fireEvent.click(screen.getByRole("button", { name: "More for Trailer" }));
  expect(screen.getByRole("menuitem", { name: "Stop" }).className).toBe("mi danger");
  const lines = within(screen.getByRole("menu")).getAllByRole("separator");
  expect(lines.map((l) => l.nextElementSibling!.textContent)).toEqual(["Delete"]);
});

it("downloading the models, in Settings and the first setup", async () => {
  const speech = new FakeSpeech();
  speech.none();
  render(<SpeechModel speech={speech} />);
  fireEvent.click(await screen.findByRole("button", { name: "Download models" }));
  act(() => speech.step(40));
  expect(screen.getByRole("button", { name: "Stop the download" }).className).toBe("tp danger");
});

it("moving a folder", async () => {
  const d = desktop(JAKUB);
  d.projects.rows = [{ id: "a", name: "Pilot", lengthMs: 1000, editedMs: 1, state: "ready", percent: null }];
  render(<App platform={d.platform} />);
  await openSettings("Storage");
  await screen.findByText(d.projects.where);
  fireEvent.click(screen.getByRole("button", { name: "Change Projects folder" }));
  fireEvent.click(await screen.findByRole("button", { name: "Move projects" }));
  const dialog = await screen.findByRole("dialog", { name: "Moving projects" });
  expect(within(dialog).getByRole("button", { name: "Stop" }).className).toBe("btn danger");
});

it("the icons have the red of the buttons, also under the pointer", () => {
  const css = readFileSync("client/ui/src/components/app.css", "utf8");
  expect(css).toContain(".btn.danger{background:var(--err-bg);border-color:transparent;color:var(--err)}");
  expect(css).toContain(".tp.danger{background:var(--err-bg);color:var(--err)}");
  expect(css.indexOf(".tp.danger{"), "after the plain icon's hover, which weighs the same").toBeGreaterThan(css.indexOf(".tp:hover{"));
});
