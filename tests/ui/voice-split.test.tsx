// DUB-56: Export mutes single characters, and has no level slider once the original voices are split from the music.
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ExportScreen } from "../../client/ui/src/features/export/ExportScreen";
import { SpeechModel } from "../../client/ui/src/features/speech/SpeechModel";
import { stepName } from "../../client/ui/src/features/speech/steps";
import { FakeExport, FakePicker, FakeSpeech } from "./fakes/platform";

function open(change?: (e: FakeExport) => void) {
  const exporter = new FakeExport();
  change?.(exporter);
  render(<ExportScreen project="a" exporter={exporter} picker={new FakePicker()} />);
  return exporter;
}
const row = async (name: string) => (await screen.findByText(name, { selector: ".export-voice span" })).closest(".export-voice") as HTMLElement;

describe("Mute single voices (DUB-56)", () => {
  // Jakub, 20 Dec 14:34: "you should be able to mute only certain voices".
  it("lists the characters, each with Mute, and exports without the muted ones", async () => {
    const exporter = open();
    const bolt = await row("Bolt");
    const mute = within(bolt).getByRole("button", { name: "Mute" });
    expect(mute.getAttribute("aria-pressed")).toBe("false");
    expect(mute.getAttribute("title")).toBe("Mute");
    fireEvent.click(mute);
    const unmute = within(bolt).getByRole("button", { name: "Unmute" });
    expect(unmute.getAttribute("aria-pressed")).toBe("true");
    expect(within(await row("Vela")).getByRole("button", { name: "Mute" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(exporter.runs.length).toBe(1));
    expect(exporter.runs[0]!.options.muted).toEqual(["b"]);
  });

  it("starts with the characters muted last time", async () => {
    open((e) => { e.infoOf.characters[0]!.muted = true; });
    expect(within(await row("Vela")).getByRole("button", { name: "Unmute" })).toBeTruthy();
    expect(within(await row("Bolt")).getByRole("button", { name: "Mute" })).toBeTruthy();
  });

  it("Unmute puts a character back", async () => {
    const exporter = open((e) => { e.infoOf.characters[0]!.muted = true; });
    fireEvent.click(within(await row("Vela")).getByRole("button", { name: "Unmute" }));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(exporter.runs.length).toBe(1));
    expect(exporter.runs[0]!.options.muted).toEqual([]);
  });

  it("has no level slider once the voices are split from the music: nothing is turned down", async () => {
    open((e) => { e.infoOf.split = true; });
    await row("Vela");
    expect(screen.queryByLabelText("Original voices")).toBeNull();
  });

  it("keeps the level slider while the voice split models aren't downloaded", async () => {
    open();
    await row("Vela");
    expect(screen.getByLabelText("Original voices")).toBeTruthy();
    expect(screen.getByText("−15 dB")).toBeTruthy();
  });

  it("the first export of a project says it is splitting the voices from the music", async () => {
    const exporter = open((e) => { e.infoOf.split = true; });
    await row("Vela");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(exporter.progress).toBeTruthy());
    exporter.step!("split", 40);
    expect((await screen.findAllByText("Splitting voices from music 40%")).length).toBeGreaterThan(0);
    exporter.progress!(10);
    expect((await screen.findAllByText("Exporting 10%")).length).toBeGreaterThan(0);
  });

  it("says on Export where to get the voice split files while they aren't here", async () => {
    open();
    await row("Vela");
    expect(screen.getByText(/Download the voice split files in Settings/)).toBeTruthy();
  });

  it("Settings offers the voice split files to people who already have a lines model", async () => {
    const speech = new FakeSpeech();
    speech.split = 262_200_482;
    render(<SpeechModel speech={speech} list />);
    const line = await screen.findByText(/The voice split files \(262 MB\) are still needed to mute single voices\./);
    fireEvent.click(within(line).getByRole("button", { name: "Download" }));
    await waitFor(() => expect(speech.downloads).toBe(1));
  });

  it("Settings says nothing about them once they're here", async () => {
    render(<SpeechModel speech={new FakeSpeech()} list />);
    await screen.findByRole("radiogroup");
    expect(screen.queryByText(/voice split files/)).toBeNull();
  });

  // Jakub, 20 Dec 17:36: "Can we not split them on project creation".
  it("a new project says it is splitting and saving the voices, in Export's words", () => {
    expect(stepName("split")).toBe("Splitting voices from music…");
    expect(stepName("takes")).toBe("Saving each voice…");
  });
});
