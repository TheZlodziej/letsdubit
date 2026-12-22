// DUB-81: "customization of colors through settings with 2 defaults (dark/light mode)" and "search setting is missing
// (very important thing to have in this kind of setup)" (Jakub, 22 Dec).
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { DEFAULTS } from "../../client/ui/src/theme/theme";
import { desktopPlayer, JAKUB } from "./fakes/platform";
import { openSection, openSettings } from "./fakes/settings";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
afterEach(cleanup);
beforeEach(() => document.documentElement.removeAttribute("style"));
const shown = (name: string) => document.documentElement.style.getPropertyValue(`--${name}`);
const accent = (hex: string) => `light-dark(${DEFAULTS.light.accent}, ${hex})`;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

async function appearance(profile = JAKUB) {
  const d = desktopPlayer(profile);
  render(<App platform={d.platform} />);
  return { ...d, box: await openSettings("Appearance") };
}

describe("Own colours (AC5)", () => {
  it("an accent shows at once and is saved with its theme only", async () => {
    const d = await appearance();
    fireEvent.click(within(d.box).getByRole("button", { name: "Teal" }));
    expect(shown("accent")).toBe(accent("#0B8272"));
    expect(d.profile.saved).toEqual([]);
    save();
    await waitFor(() => expect(d.profile.saved.at(-1)?.colours).toEqual({ light: {}, dark: { accent: "#0B8272" } }));
  });

  it("they are there after a restart, and Use default takes them back", async () => {
    const d = await appearance({ ...JAKUB, colours: { light: {}, dark: { panels: "#202020" } } });
    expect(shown("card")).toBe(`light-dark(${DEFAULTS.light.card}, #202020)`);
    const field = within(d.box).getByRole("textbox", { name: "Panels" });
    expect((field as HTMLInputElement).value).toBe("#202020");
    fireEvent.click(within(field.closest<HTMLElement>(".fld")!).getByRole("button", { name: "Use default" }));
    expect(shown("card")).toBe("");
    save();
    await waitFor(() => expect(d.profile.saved.at(-1)?.colours).toEqual({ light: {}, dark: {} }));
  });

  it("a code that isn't a colour changes nothing and goes back", async () => {
    const { box } = await appearance();
    const field = within(box).getByRole("textbox", { name: "Text" }) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "#12" } });
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(shown("text")).toBe("");
    fireEvent.blur(field);
    expect(field.value).toBe(DEFAULTS.dark.text);
  });

  it("leaving without Save puts the saved look back", async () => {
    const { box } = await appearance();
    fireEvent.click(within(box).getByRole("button", { name: "Pink" }));
    expect(shown("accent")).toBe(accent("#CF3482"));
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    fireEvent.click(await screen.findByRole("button", { name: /^(Leave|Discard)/ }));
    await waitFor(() => expect(shown("accent")).toBe(""));
  });

  it("Light and Dark each keep their own", async () => {
    const { box } = await appearance({ ...JAKUB, colours: { light: { accent: "#D12F42" }, dark: {} } });
    expect(within(box).getByRole("button", { name: "Indigo" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(box).getByRole("radio", { name: "Light" }));
    expect(within(box).getByRole("heading", { name: "Light theme colours" })).toBeTruthy();
    expect(within(box).getByRole("button", { name: "Red" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("Search (AC7)", () => {
  const search = (q: string) => fireEvent.change(screen.getByLabelText("Search settings"), { target: { value: q } });
  const names = () => [...document.querySelectorAll(".set-open .set-name, .set-open h3")].filter((e) => !e.closest("[hidden]")).map((e) => e.textContent);

  it("shows only what matches, from every section, ready to change", async () => {
    await appearance();
    search("folder");
    expect(names()).toEqual(["Projects folder"]);
    search("name");
    expect(names()).toEqual(["Name"]);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kuba" } });
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("finds the mic test by its parts, says when there's nothing, and Enter doesn't save", async () => {
    const d = await appearance();
    search("hear myself");
    expect(names()).toEqual(["Microphone"]);
    search("zzz");
    expect(screen.getByText("No settings with “zzz”")).toBeTruthy();
    expect(fireEvent.keyDown(screen.getByLabelText("Search settings"), { key: "Enter" })).toBe(false);
    expect(d.profile.saved).toEqual([]);
    await openSection("Profile");
    expect((screen.getByLabelText("Search settings") as HTMLInputElement).value).toBe("");
  });
});

// Jakub, 22 Dec: "The hear myself and Input level isnt a setting just indication when testing microphone so it should all
// be kept under microphone option"; "The run setup wizard again could be an option in the list, not the screen on its own."
describe("Sections", () => {
  it("the input level is part of Microphone, and Run setup again is in the list", async () => {
    await appearance();
    const audio = await openSection("Audio");
    expect(audio.querySelectorAll(".set-name")).toHaveLength(1);
    expect(within(audio).getByLabelText("Input level").closest(".mic")).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Settings sections" })).getByRole("button", { name: "Run setup again" })).toBeTruthy();
  });

  // "I don't like how the settings are not full width."
  it("the open section fills the width (stylesheet)", () => {
    const rule = css.match(/\n\.set-open\{([^}]*)\}/)![1];
    expect(rule).toMatch(/flex:1/);
    expect(rule).not.toMatch(/max-width/);
  });
});
