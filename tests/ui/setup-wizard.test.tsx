// DUB-21: the setup wizard replaces the first-launch screen (Jakub, 16 Dec:
// "No more login screen on host PC. Replace it with setup wizard ... whatever you can pick
// in settings. Keep it updated if we add more settings. Add one more option in settings at
// the very bottom, to go through the wizard again").
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop, FakeMic, FakeVideos, JAKUB } from "./fakes/platform";
import { openSettings } from "./fakes/settings";

const full = (profile = null as typeof JAKUB | null) => {
  const d = desktop(profile);
  return { d, platform: { ...d.platform, mic: new FakeMic() } };
};
const steps = () => within(screen.getByRole("list", { name: "Setup steps" })).getAllByRole("listitem").map((li) => li.lastChild!.textContent);
const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const step = async (title: string) => screen.findByRole("heading", { level: 2, name: title });
/** Settings' sections, by name. */
const sections = async () => within(await screen.findByRole("navigation", { name: "Settings sections" })).getAllByRole("button").map((b) => b.textContent);
/** From the first step to Storage. */
async function toStorage() {
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Jakub" } });
  for (let i = 0; i < 3; i++) fireEvent.click(btn("Next"));
  await step("Storage");
}

describe("Setup wizard (DUB-21)", () => {
  it("AC1: opens on first launch with the Settings steps in order; Profile has no Skip", async () => {
    render(<App platform={full().platform} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Set up Let's dub it!" })).toBeTruthy();
    expect(steps()).toEqual(["Profile", "Audio", "Appearance", "Storage", "Models"]);
    await step("Profile");
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    expect(screen.getByRole("listitem", { current: "step" }).lastChild!.textContent).toBe("Profile");
  });

  it("AC2: keeps Next off and says why while the name is wrong", async () => {
    render(<App platform={full().platform} />);
    const name = await screen.findByLabelText("Name");
    expect(btn("Next").disabled).toBe(true);
    fireEvent.change(name, { target: { value: "J" } });
    fireEvent.change(name, { target: { value: "" } });
    expect(screen.getByText("Type a name.")).toBeTruthy();
    expect(btn("Next").disabled).toBe(true);
  });

  it("AC3: Next, Back and Skip move through the steps; Finish saves without a relay and opens Projects", async () => {
    const { d, platform } = full();
    render(<App platform={platform} />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: " Jakub " } });
    fireEvent.click(btn("Next"));
    await step("Audio");
    expect(screen.getByLabelText("Microphone")).toBeTruthy();
    fireEvent.click(btn("Back"));
    expect((await screen.findByLabelText("Name") as HTMLInputElement).value).toBe(" Jakub ");
    fireEvent.click(btn("Next"));
    fireEvent.click(btn("Skip"));
    await step("Appearance");
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.style.colorScheme).toBe("dark");
    fireEvent.click(btn("Next"));
    await step("Storage");
    expect(screen.getByText("Projects folder")).toBeTruthy();
    fireEvent.click(btn("Next"));
    await step("Models");
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.queryByLabelText("Relay server")).toBeNull();
    fireEvent.click(btn("Finish"));
    await screen.findByRole("heading", { name: "Projects" });
    expect(d.profile.saved).toEqual([{ name: "Jakub", relayUrl: "", webUrl: "", theme: "dark", colours: { light: {}, dark: {} } }]);
  });

  it("AC4: Lines recognition offers the models to download; the download goes on after Finish", async () => {
    const { d, platform } = full();
    d.speech.none();
    render(<App platform={platform} />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Jakub" } });
    for (let i = 0; i < 4; i++) fireEvent.click(btn("Next"));
    await step("Models");
    // Jakub, 20 Dec 18:01: "Put all model downloads on one wizard pages", and nothing is forced: "a player might
    // just want to create join a game ... Notify him that without the models he won't be abple to create his own
    // projects". 18:12: one Download for all of them, nothing to select.
    await screen.findByText("Whisper Large v3 Turbo");
    expect(document.querySelectorAll("[data-file]").length).toBe(5);
    // 20:09, on a screenshot: the group headings struck out, and the explanation moved from above the list to under it.
    expect(document.querySelector(".model-group")).toBeNull();
    expect(screen.queryByText("Voice split")).toBeNull();
    const why = screen.getByText("Required to create your own projects. You don't need them to join a game.");
    expect(document.querySelector(".models")!.compareDocumentPosition(why) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/Needed to make your/)).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect((btn("Finish") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Download models" }));
    fireEvent.click(btn("Finish"));
    await screen.findByRole("heading", { name: "Projects" });
    expect(d.speech.downloads).toBe(1);
    expect(d.speech.stopped).toBe(0);
  });

  it("AC5: Settings' sections end with it; Run setup again opens the wizard filled in; Cancel changes nothing", async () => {
    const { d, platform } = full(JAKUB);
    render(<App platform={platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    expect((await sections()).at(-1)).toBe("Run setup again");
    fireEvent.click(btn("Run setup again"));
    expect(((await screen.findByLabelText("Name")) as HTMLInputElement).value).toBe("Jakub");
    expect(screen.getByRole("button", { name: "Skip" })).toBeTruthy();
    fireEvent.click(btn("Cancel"));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(d.profile.saved).toEqual([]);
    fireEvent.click(btn("Run setup again"));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Kuba" } });
    for (let i = 0; i < 4; i++) fireEvent.click(btn("Next"));
    fireEvent.click(btn("Finish"));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(d.profile.saved).toEqual([{ name: "Kuba", relayUrl: JAKUB.relayUrl, webUrl: JAKUB.webUrl, theme: JAKUB.theme, colours: JAKUB.colours }]);
  });

  // About has nothing to set (DUB-167).
  it("AC6: every Settings group has a wizard step, in the same order", async () => {
    const { platform } = full(JAKUB);
    const { unmount } = render(<App platform={platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const groups = (await sections()).filter((t) => t !== "Run setup again" && t !== "About");
    unmount();
    render(<App platform={full().platform} />);
    await screen.findByRole("heading", { level: 1, name: "Set up Let's dub it!" });
    expect(steps()).toEqual(groups);
  });

  it("AC7: a profile without a relay address opens Settings without an error", async () => {
    const { platform } = full({ ...JAKUB, relayUrl: "", webUrl: "" });
    render(<App platform={platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(screen.queryByText("Type the relay server address.")).toBeNull();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kuba" } });
    expect(btn("Save").disabled).toBe(false);
  });

  // Jakub, 21 Dec 19:48: "missing library folder in wizard". AC6 only compares the groups, so it missed a field.
  it("AC8: the Storage step has the same fields as Settings' Storage, Library folder included", async () => {
    const labels = (root: Element) => [...root.querySelectorAll(".set-name")].map((l) => l.textContent);
    const { unmount } = render(<App platform={{ ...full(JAKUB).platform, videos: new FakeVideos() }} />);
    const inSettings = labels(await openSettings("Storage"));
    unmount();
    render(<App platform={{ ...full().platform, videos: new FakeVideos() }} />);
    await toStorage();
    expect(labels(document.querySelector(".setup-step")!)).toEqual(inSettings);
    expect(inSettings).toEqual(["Projects folder", "Library folder"]);
  });

  it("AC9: Change in the wizard uses another Library folder and leaves the Projects folder alone", async () => {
    const { d, platform } = full();
    const videos = new FakeVideos();
    const [was, projects] = [videos.where, d.projects.where];
    d.picker.nextFolder = "E:\\Dubs";
    render(<App platform={{ ...platform, videos }} />);
    await toStorage();
    await screen.findByText(was);
    fireEvent.click(btn("Change Library folder"));
    expect(await screen.findByText("E:\\Dubs")).toBeTruthy();
    expect(d.picker.folderAsks).toEqual([{ title: "Library folder", start: was }]);
    // Nothing is changed before Finish (DUB-145).
    expect(videos.where).toBe(was);
    fireEvent.click(btn("Next"));
    fireEvent.click(await screen.findByRole("button", { name: "Finish" }));
    await screen.findByRole("heading", { name: "Projects" });
    expect(videos.where).toBe("E:\\Dubs");
    expect(d.projects.where).toBe(projects);
  });
});
