// DUB-181, Jakub, 26 Dec: "Add different app languages based on yaml files. The language should be chosen in wizard
// first. Add support for english and polish for now."
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { setLanguage } from "../../client/ui/src/language";
import type { Profile } from "../../client/ui/src/ports";
import { FakeMic, JAKUB, browser, desktop } from "./fakes/platform";
import { choose, optionsOf } from "./fakes/select";
import { openSettings } from "./fakes/settings";

/** The language kept on this computer, and what the computer is set to. */
function choice(kept: string | null, system: string[]) {
  const it = { kept, load: () => it.kept, save: (code: string) => { it.kept = code; }, system: () => system };
  return it;
}
function open(profile: Profile | null, kept: string | null, system: string[]) {
  const d = desktop(profile), language = choice(kept, system);
  render(<App platform={{ ...d.platform, mic: new FakeMic(), language }} />);
  return { d, language };
}
const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const picker = (name: string) => () => screen.getByRole("combobox", { name });
const title = (level: number, name: string) => screen.findByRole("heading", { level, name });

afterEach(() => { cleanup(); setLanguage("en"); });

describe("the setup wizard", () => {
  it("asks for the language first, starting with the computer's, and follows it at once", async () => {
    const { language } = open(null, null, ["pl-PL", "en-US"]);
    await title(1, "Skonfiguruj Let's dub it!");
    expect(document.documentElement.lang).toBe("pl");
    const steps = within(screen.getAllByRole("list")[0]).getAllByRole("listitem");
    expect(steps[0].getAttribute("aria-current")).toBe("step");
    expect(steps[0].textContent).toContain("Język");
    expect(optionsOf(picker("Język"))).toEqual(["English", "Polski"]);

    await choose(picker("Język"), "en");
    await title(1, "Set up Let's dub it!");
    fireEvent.click(btn("Next"));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Jakub" } });
    expect(language.kept, "until Finish").toBeNull();
    for (const _ of [1, 2, 3, 4]) fireEvent.click(btn("Next"));
    fireEvent.click(btn("Finish"));
    await title(1, "Projects");
    expect(language.kept).toBe("en");
  });

  it("starts in English where the app doesn't have the computer's language", async () => {
    open(null, null, ["de-DE"]);
    await title(1, "Set up Let's dub it!");
  });

  it("goes back to the old language on Cancel", async () => {
    const { language } = open(JAKUB, "en", ["pl"]);
    await openSettings("Appearance");
    fireEvent.click(btn("Run setup again"));
    await choose(picker("Language"), "pl");
    fireEvent.click(await screen.findByRole("button", { name: "Anuluj" }));
    await title(1, "Settings");
    expect(language.kept).toBe("en");
  });
});

describe("Settings", () => {
  it("shows a picked language at once and keeps it on Save", async () => {
    const { language } = open(JAKUB, null, ["en"]);
    await openSettings("Appearance");
    await choose(picker("Language"), "pl");
    await title(1, "Ustawienia");
    expect(language.kept).toBeNull();
    fireEvent.click(btn("Zapisz"));
    await waitFor(() => expect(language.kept).toBe("pl"));
    expect(screen.getByText("Pomyślnie zapisano.")).toBeTruthy();
  });

  it("goes back to the kept language when it's left without saving", async () => {
    const { language } = open(JAKUB, "en", ["en"]);
    await openSettings("Appearance");
    await choose(picker("Language"), "pl");
    fireEvent.click(await screen.findByRole("link", { name: "Projekty" }));
    fireEvent.click(await screen.findByRole("button", { name: "Odrzuć zmiany" }));
    await title(1, "Projects");
    expect(language.kept).toBe("en");
  });
});

describe("the language at the start", () => {
  it("is the one kept", async () => {
    open(JAKUB, "pl", ["en"]);
    await title(1, "Projekty");
  });

  it("stays English for who already used the app, until they pick another", async () => {
    open(JAKUB, null, ["pl"]);
    await title(1, "Projects");
  });

  it("is the browser's on a player's page", () => {
    render(<App platform={{ ...browser(undefined, "Ola").platform, language: choice(null, ["pl-PL"]) }} />);
    expect(screen.getAllByText("Dołącz do pokoju").length).toBeTruthy();
  });
});

// Polish is longer: under a project's name, "Voices out of date…" ran over the next columns in a small window.
it("a warning under a project's name is cut at the end of its column", () => {
  expect(readFileSync("client/ui/src/components/app.css", "utf8")).toContain(".note-btn>.status{max-width:100%}");
});

// Jakub, 26 Dec: "this shortcut screen looks bad. maybe meke the shortcuts appear with constant height or something":
// a text on two lines stretched its keys. And "the appearance labels are larger. they should be the same size".
describe("Settings' looks", () => {
  const css = readFileSync("client/ui/src/components/app.css", "utf8");
  it("every shortcut has one height, on one line", () => {
    expect(css).toMatch(/\.keys\{[^}]*grid-auto-rows:28px/);
    expect(css).toMatch(/\.keys>div\{[^}]*align-items:center[^}]*white-space:nowrap/);
  });
  it("the labels above Theme and the colours are as big as those beside a field", () => {
    expect(css).toContain(".set-part>h3{font-size:14px;line-height:20px;font-weight:500}");
    expect(css).toMatch(/\.set-name\{[^}]*font-weight:500/);
  });
});
