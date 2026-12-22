// DUB-85: "confirmation before kicking someone out of party" (Jakub, 22 Dec).
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { playDesktop } from "./fakes/platform";
import { OPEN, hostParty } from "./fakes/play";

const OLA = { peer: 1, name: "Ola", device: "browser" as const, connected: true };
const MAREK = { peer: 2, name: "Marek", device: "desktop" as const, connected: true };
const VELA = { id: "v", name: "Vela", colour: "#A98BFF", lines: 1, part: { kind: "player" as const, name: "Ola" } };

async function askAboutOla() {
  const d = playDesktop();
  render(<App platform={d.platform} />);
  const party = within(await hostParty(d.host, { ...OPEN, players: [OLA, MAREK], cast: [VELA] }));
  fireEvent.click(party.getByRole("button", { name: "Remove Ola" }));
  return d;
}
const ask = () => screen.queryByRole("alertdialog");
const press = (name: string) => fireEvent.click(within(ask()!).getByRole("button", { name }));

describe("Removing a player from the party asks first", () => {
  it("says who and what happens, and removes nobody yet; Cancel has the focus", async () => {
    const d = await askAboutOla();
    expect(screen.getByRole("alertdialog", { name: "Remove Ola from the party?" })).toBeTruthy();
    expect(ask()!.textContent).toContain("Ola will have to join again to come back. Ola's characters go back to the original voice.");
    expect(document.activeElement?.textContent).toBe("Cancel");
    expect(d.host.removed).toEqual([]);
  });

  it("Remove player removes only them and closes the question", async () => {
    const d = await askAboutOla();
    press("Remove player");
    expect(d.host.removed).toEqual([1]);
    expect(ask()).toBeNull();
  });

  it.each(["Cancel", "Close"])("%s keeps them", async (button) => {
    const d = await askAboutOla();
    press(button);
    expect(ask()).toBeNull();
    expect(d.host.removed).toEqual([]);
  });

  it("Escape keeps them", async () => {
    const d = await askAboutOla();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(ask()).toBeNull();
    expect(d.host.removed).toEqual([]);
  });

  it("someone with no character: nothing about characters", async () => {
    await askAboutOla();
    press("Cancel");
    fireEvent.click(screen.getByRole("button", { name: "Remove Marek" }));
    expect(ask()!.textContent).toContain("Marek will have to join again to come back.");
    expect(ask()!.textContent).not.toContain("original voice");
  });

  it("follows a new name, and goes away when they leave by themselves", async () => {
    const d = await askAboutOla();
    act(() => d.host.emit({ players: [{ ...OLA, name: "Aleksandra" }, MAREK] }));
    expect(screen.getByRole("alertdialog", { name: "Remove Aleksandra from the party?" })).toBeTruthy();
    act(() => d.host.emit({ players: [MAREK] }));
    expect(ask()).toBeNull();
    expect(d.host.removed).toEqual([]);
  });
});
