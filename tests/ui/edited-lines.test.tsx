// DUB-122. Jakub, 24 Dec: "I dont think editing a project when you are playing should be allowed". The party's project is
// locked from Start recording until the recording ends; in the lobby it can still be edited.
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { FakeExport, playDesktop } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

afterEach(cleanup);

const project = (id: string, name: string): Project => ({ id, name, lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null });
const script = (character: string) => ({ characters: [{ id: "v", name: character, colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] });
const nav = (name: string) => fireEvent.click(within(screen.getByRole("navigation")).getByRole("link", { name }));
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const row = async (name: string) => (await screen.findByText(name, { selector: "[data-name]" })).closest(".tr") as HTMLElement;
const editorOpen = () => screen.queryByRole("listbox", { name: "Lines" }) !== null;

type Desktop = ReturnType<typeof playDesktop>;
async function lobby(before?: (d: Desktop) => Promise<void>) {
  const d = playDesktop();
  d.projects.rows = [project("a", "Pilot"), project("b", "Finale")];
  d.projects.scripts.a = script("Vela");
  d.projects.scripts.b = script("Bolt");
  render(<App platform={{ ...d.platform, exporter: new FakeExport() }} />);
  await screen.findByRole("navigation");
  await before?.(d);
  await hostParty(d.host);
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
  act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "host" } }] }));
  return d;
}

async function recording(before?: (d: Desktop) => Promise<void>) {
  const d = await lobby(before);
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  await screen.findByRole("button", { name: "End recording" });
  // Result can be looked at while recording goes on, and Projects from there.
  nav("Result");
  nav("Projects");
  await row("Pilot");
  return d;
}

describe("The project being recorded can't be changed", () => {
  it("Edit, Delete and every item that changes it are off, and double-click doesn't open it, until the recording ends", async () => {
    const d = await recording();
    expect([button("Edit Pilot").disabled, button("Edit Pilot").title]).toEqual([true, "Edit it once the recording ends"]);
    expect([button("Delete Pilot").disabled, button("Delete Pilot").title]).toEqual([true, "Delete it once the recording ends"]);
    fireEvent.doubleClick(await row("Pilot"));
    expect(editorOpen()).toBe(false);
    fireEvent.contextMenu(await row("Pilot"));
    const m = screen.getByRole("menu", { name: "Pilot actions" });
    const off = (name: string) => (within(m).getByRole("menuitem", { name }) as HTMLButtonElement).disabled;
    for (const name of ["Edit", "Rename", "Regenerate", "Delete"]) expect([name, off(name)]).toEqual([name, true]);
    // The open menu follows.
    act(() => d.host.emit({ recording: false }));
    for (const name of ["Edit", "Rename", "Regenerate", "Delete"]) expect([name, off(name)]).toEqual([name, false]);
    expect(button("Edit Pilot").title).toBe("Edit");
  });

  it("another project can still be edited", async () => {
    await recording();
    expect(button("Delete Finale").disabled).toBe(false);
    fireEvent.click(button("Edit Finale"));
    await waitFor(() => expect(editorOpen()).toBe(true));
  });

  it("nor does Edit on a notification from before", async () => {
    const d = await recording(async (d) => {
      act(() => { d.projects.update("a", { state: "finding", percent: 50 }); });
      act(() => { d.projects.update("a", { state: "ready", percent: null }); });
    });
    const edit = () => {
      if (!screen.queryByRole("dialog", { name: "Notifications" })) fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
      fireEvent.click(within(screen.getByRole("dialog", { name: "Notifications" })).getByRole("button", { name: "Edit" }));
    };
    edit();
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(editorOpen()).toBe(false);
    act(() => d.host.emit({ recording: false }));
    edit();
    await waitFor(() => expect(editorOpen()).toBe(true));
  });
});

describe("The project edited while the lobby is open", () => {
  it("can be edited", async () => {
    await lobby();
    nav("Projects");
    await row("Pilot");
    fireEvent.click(button("Edit Pilot"));
    await waitFor(() => expect(editorOpen()).toBe(true));
  });

  it("a cut that ends while the lobby is shown: it can't be started meanwhile, then its lines are read again", async () => {
    const d = await lobby();
    act(() => { d.projects.update("a", { state: "copying", percent: 40 }); });
    expect(button("Start recording").disabled).toBe(true);
    d.projects.scripts.a = { characters: [{ id: "v", name: "Vela the second", colour: "#A98BFF" }], lines: [] };
    act(() => { d.projects.update("a", { state: "ready", percent: null }); });
    await waitFor(() => expect(d.host.casts.at(-1)!.map((c) => [c.name, c.lines])).toEqual([["Vela the second", 0]]));
  });
});
