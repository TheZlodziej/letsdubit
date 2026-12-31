// DUB-78: the whole editor was drawn again on every frame while the video played.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createPlayhead } from "../../client/ui/src/components/playhead";
import { EditorScreen } from "../../client/ui/src/features/projects/EditorScreen";
import type { Line, Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const project: Project = { id: "p", name: "Pilot", lengthMs: 20_000, editedMs: 0, state: "ready", percent: null };

describe("The playhead", () => {
  it("tells whoever listens when it moves, and only then", () => {
    const p = createPlayhead();
    let heard = 0;
    const stop = p.subscribe(() => { heard++; });
    p.move(10);
    p.move(10);
    expect([p.ms, heard]).toEqual([10, 1]);
    stop();
    p.move(20);
    expect([p.ms, heard]).toEqual([20, 1]);
  });

  it("moving doesn't draw the lines again, only the time, the subtitles and the playhead", async () => {
    let drawn = 0;
    // Rows and timeline blocks look up their line's character each time they are drawn.
    const line = (id: string, startMs: number, text: string) => Object.defineProperty({ id, startMs, endMs: startMs + 2000, text }, "character", { enumerable: true, get: () => { drawn++; return "v"; } }) as Line;
    const d = desktop();
    d.projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [line("1", 1000, "Hold on."), line("2", 5000, "Ha!")] };
    // As it is: a copy would lose the counting.
    d.projects.script = async () => d.projects.scripts.p;
    const { container } = render(<EditorScreen project={project} projects={d.projects} onDirty={() => {}} />);
    const video = (await screen.findByLabelText("Pilot video")) as HTMLVideoElement;
    await screen.findByLabelText("Tick line 2");
    const to = (ms: number) => act(() => { video.currentTime = ms / 1000; fireEvent.timeUpdate(video); });
    const seen = () => [container.querySelector("[data-time]")!.textContent, container.querySelector(".stage-subs")!.textContent, container.querySelector<HTMLElement>("[data-playhead]")!.style.left];
    to(500);
    expect(seen()).toEqual(["0:00.5", "", "200px"]);
    const before = drawn;
    to(700);
    to(5500);
    expect(seen()).toEqual(["0:05.5", "Ha!", "400px"]);
    // Once, by the subtitle that came up, for its character's colour (DUB-200); drawing the lines again looks up both.
    expect(drawn - before).toBe(1);
  });
});
