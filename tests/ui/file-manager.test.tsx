// DUB-222. The test on Jakub's MacBook, 2 January: Library's menu said "Reveal in File Explorer" on a Mac.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { setLanguage } from "../../client/ui/src/language";
import { FakeVideos, playDesktop } from "./fakes/platform";

const on = (platform: string) => Object.defineProperty(navigator, "platform", { value: platform, configurable: true });
afterEach(() => { cleanup(); localStorage.clear(); setLanguage("en"); delete (navigator as { platform?: string }).platform; });

describe("the folder's menu item names the computer's own file manager", () => {
  it.each([
    ["MacIntel", "Reveal in Finder", "Pokaż w Finderze"],
    ["Win32", "Reveal in File Explorer", "Pokaż w eksploratorze plików"],
    ["Linux x86_64", "Reveal in file manager", "Pokaż w menedżerze plików"],
  ])("on %s, in Projects and Library", async (platform, en, pl) => {
    on(platform);
    for (const [language, name, projects, library] of [["en", en, "Projects", "Library"], ["pl", pl, "Projekty", "Biblioteka"]] as const) {
      const d = playDesktop({ choice: "online" });
      d.projects.rows = [{ id: "a", name: "Pilot", lengthMs: 1000, editedMs: 1, state: "ready", percent: null }];
      const videos = new FakeVideos();
      videos.rows = [{ folder: "/V/Pilot", video: "/V/Pilot/v.mp4", project: "Muffin", voices: [], lengthMs: 1000, sizeBytes: 1, dubbedMs: 1, inLibrary: true }];
      setLanguage(language);
      render(<App platform={{ ...d.platform, language: { load: () => language, save: () => {}, system: () => [language] }, videos }} />);
      for (const [view, row] of [[projects, "Pilot"], [library, "Muffin"]]) {
        fireEvent.click(await screen.findByRole("link", { name: view }));
        fireEvent.contextMenu(await screen.findByText(row));
        expect(screen.getByRole("menuitem", { name })).toBeTruthy();
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      }
      cleanup();
    }
  });
});
