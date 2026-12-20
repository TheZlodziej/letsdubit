// DUB-56: Export mutes single characters, and has no level slider once the original voices are split from the music.
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    expect(screen.getByText(/Download the voice split model in Settings/)).toBeTruthy();
  });

  // Jakub, 20 Dec 17:55: "The settings tab looks terrible. Yes it is showing that i need to download something but
  // the model is not show, there is no option to remove it, the progress went to current lines-recognition model."
  const splitRow = async () => (await screen.findByText("Voice split", { selector: ".model-name" })).closest(".model") as HTMLElement;

  it("Settings shows the voice split model as a model of its own, with its size", async () => {
    render(<SpeechModel speech={new FakeSpeech()} list />);
    const row = await splitRow();
    expect(screen.getByText("Voice split model", { selector: ".ilb" })).toBeTruthy();
    expect(within(row).getByText("262 MB")).toBeTruthy();
    expect(row.getAttribute("data-model")).toBe("voice-split");
    // Jakub, 20 Dec 18:01: "Even if there is one option, display it as multiple (but with one option to select)".
    const group = screen.getByRole("radiogroup", { name: "Voice split model" });
    expect(within(group).getAllByRole("radio").map((r) => r.getAttribute("aria-checked"))).toEqual(["true"]);
    // "tell the user to select one of each", and "Notify him that without the models he won't be abple to create his own projects".
    expect(screen.getByText("Select one of each and download it. Without both models you can't make your own projects. Joining a game works without them.")).toBeTruthy();
    // Not one of the lines recognition models to pick from.
    expect(within(screen.getByRole("radiogroup", { name: "Lines recognition model" })).queryByText("Voice split")).toBeNull();
    expect(screen.queryByText(/voice split files/)).toBeNull();
  });

  it("its Download gets only it, and the progress is on its own row, not the lines model's", async () => {
    const speech = new FakeSpeech();
    speech.split.left = speech.split.bytes;
    render(<SpeechModel speech={speech} list />);
    const row = await splitRow();
    fireEvent.click(within(row).getByRole("button", { name: "Download Voice split" }));
    await waitFor(() => expect(speech.running()?.id).toBe("voice-split"));
    expect(speech.chose).toEqual([]);
    act(() => speech.step(30));
    expect((within(row).getByRole("progressbar", { name: "Downloading the voice split model" }) as HTMLProgressElement).value).toBe(30);
    const lines = screen.getByRole("radiogroup", { name: "Lines recognition model" });
    expect(within(lines).queryByRole("progressbar")).toBeNull();
    await act(async () => speech.finish());
    expect(await within(await splitRow()).findByRole("button", { name: "Remove Voice split" })).toBeTruthy();
  });

  it("it can be removed, after asking", async () => {
    const speech = new FakeSpeech();
    render(<SpeechModel speech={speech} list />);
    fireEvent.click(within(await splitRow()).getByRole("button", { name: "Remove Voice split" }));
    const ask = screen.getByRole("alertdialog", { name: "Remove Voice split?" });
    expect(within(ask).getByText(/It frees 262 MB\. New projects can't be made until you download it again\./)).toBeTruthy();
    fireEvent.click(within(ask).getByRole("button", { name: "Remove model" }));
    await waitFor(() => expect(speech.removed).toEqual(["voice-split"]));
    expect(await within(await splitRow()).findByRole("button", { name: "Download Voice split" })).toBeTruthy();
  });

  // Jakub, 20 Dec 17:55: "It should also be required to download it and it shouldn't be optional (as well as lines
  // recognition) when first creating project/opening an app."
  it("a project can't be made until the voice split model is here, and New project downloads it", async () => {
    const speech = new FakeSpeech();
    speech.split.left = speech.split.bytes;
    expect((await speech.model()).ready).toBe(false);
    let ready = false;
    render(<SpeechModel speech={speech} onReady={() => { ready = true; }} />);
    expect(await screen.findByText(/The voice split model \(262 MB\) downloads with it: every project needs it\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download Whisper Large v3 Turbo" }));
    await waitFor(() => expect(speech.downloads).toBe(1));
    await act(async () => speech.finish());
    await waitFor(() => expect(ready).toBe(true));
    expect((await speech.model()).ready).toBe(true);
  });

  // Jakub, 20 Dec 17:36: "Can we not split them on project creation".
  it("a new project says it is splitting and saving the voices, in Export's words", () => {
    expect(stepName("split")).toBe("Splitting voices from music…");
    expect(stepName("takes")).toBe("Saving each voice…");
  });
});
