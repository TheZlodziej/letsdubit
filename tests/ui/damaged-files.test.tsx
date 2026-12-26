// DUB-145: the UI's part of surviving damaged files, and of changing the folders safely.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { Catch } from "../../client/ui/src/components/Stopped";
import { desktop, FakeExport, FakeMic, FakeTakes, FakeVideos, hostingDesktop, JAKUB } from "./fakes/platform";
import { hostParty } from "./fakes/play";
import { openSettings } from "./fakes/settings";

afterEach(cleanup);
const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const PROJECT = { id: "a", name: "Pilot", lengthMs: 1000, editedMs: 1, state: "ready" as const, percent: null };

describe("An error while drawing", () => {
  it("shows Something went wrong with Reload, not a blank window", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi.fn();
    const Broken = (): never => { throw new Error("boom"); };
    render(<Catch reload={reload}><Broken /></Catch>);
    quiet.mockRestore();
    expect(screen.getByRole("alert").textContent).toContain("Something went wrong");
    fireEvent.click(btn("Reload"));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("anywhere in the app", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = desktop(JAKUB);
    d.projects.rows = [{ ...PROJECT, name: { not: "text" } as unknown as string }];
    render(<App platform={d.platform} />);
    expect(await screen.findByText("Something went wrong")).toBeTruthy();
    quiet.mockRestore();
  });
});

describe("Move your projects too?", () => {
  it("highlights Move projects, and Enter presses it", async () => {
    const d = desktop(JAKUB);
    d.projects.rows = [PROJECT];
    render(<App platform={d.platform} />);
    await openSettings("Storage");
    fireEvent.click(btn("Change Projects folder"));
    const ask = within(await screen.findByRole("alertdialog", { name: "Move your projects too?" }));
    expect(ask.getByRole("button", { name: "Move projects" }).className).toBe("btn pri");
    expect(ask.getByRole("button", { name: "Leave them" }).className).toBe("btn");
    await waitFor(() => expect(document.activeElement).toBe(btn("Move projects")));
  });
});

describe("The folders in Run setup again", () => {
  async function toStorage(projects = [PROJECT]) {
    const d = desktop(JAKUB);
    const videos = new FakeVideos();
    d.projects.rows = projects;
    d.picker.nextFolder = "D:\\Dubbing";
    render(<App platform={{ ...d.platform, videos, mic: new FakeMic() }} />);
    await openSettings("Profile");
    fireEvent.click(btn("Run setup again"));
    await screen.findByRole("heading", { level: 1, name: "Set up Let's dub it!" });
    for (let i = 0; i < 3; i++) fireEvent.click(btn("Next"));
    await screen.findByRole("heading", { level: 2, name: "Storage" });
    await screen.findByText(d.projects.where);
    return { d, videos, was: d.projects.where };
  }

  it("Cancel leaves both as they were", async () => {
    const { d, videos, was } = await toStorage([]);
    const library = videos.where;
    fireEvent.click(btn("Change Projects folder"));
    await screen.findByText("D:\\Dubbing");
    fireEvent.click(btn("Change Library folder"));
    await waitFor(() => expect(screen.getAllByText("D:\\Dubbing")).toHaveLength(2));
    fireEvent.click(btn("Cancel"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Set up Let's dub it!" })).toBeNull());
    expect([d.projects.where, videos.where]).toEqual([was, library]);
  });

  it("Finish moves the projects, and a folder that can't change keeps the setup open", async () => {
    const { d, was } = await toStorage();
    fireEvent.click(btn("Change Projects folder"));
    fireEvent.click(await screen.findByRole("button", { name: "Move projects" }));
    expect(await screen.findByText("D:\\Dubbing")).toBeTruthy();
    expect(d.projects.moving).toBeNull();
    fireEvent.click(btn("Next"));
    fireEvent.click(await screen.findByRole("button", { name: "Finish" }));
    await screen.findByRole("dialog", { name: "Moving projects" });
    await act(async () => d.projects.moving!.fail("End all games and lobbies first"));
    expect(document.querySelector(".footer-error")!.textContent).toContain("End all games and lobbies first");
    expect(d.projects.where).toBe(was);
    expect(d.profile.saved).toEqual([]);
    fireEvent.click(btn("Finish"));
    await screen.findByRole("dialog", { name: "Moving projects" });
    await act(async () => d.projects.moving!.done());
    await waitFor(() => expect(d.profile.saved).toHaveLength(1));
  });
});

describe("A game nothing leads to any more", () => {
  it("is ended when the party ends by itself, so the Projects folder can change", async () => {
    const d = hostingDesktop(JAKUB, "online");
    const takes = new FakeTakes();
    render(<App platform={{ ...d.platform, takes, mic: new FakeMic(), exporter: new FakeExport() }} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
    takes.calls.length = 0;
    act(() => d.host.emit({ status: "idle" }));
    await waitFor(() => expect(takes.calls).toEqual(["end"]));
  });
});
