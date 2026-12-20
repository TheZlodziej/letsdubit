// DUB-51, Jakub 20 Dec: "dates in project and dubbed videos tabs need to match (in format)" and "we should add size
// used (disk space) column in both projects and dubbed videos tables".
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { dateTime, size } from "../../client/ui/src/features/projects/format";
import { FakeVideos, desktop } from "./fakes/platform";

const AT = new Date(2026, 11, 17, 15, 7).getTime();
const heads = () => [...document.querySelector(".th")!.children].map((h) => h.textContent?.trim());
const cellUnder = (row: Element, head: string) => row.children[heads().indexOf(head)];

describe("Projects and Dubbed videos show dates the same way (DUB-51)", () => {
  it("a project edited just now shows its date and time, not \"Just now\"", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 60_000, editedMs: AT, state: "ready", percent: null }];
    render(<App platform={d.platform} />);
    await screen.findByText("Pilot", { selector: "[data-name]" });
    expect(cellUnder(document.querySelector(".tr[data-project]")!, "Edited").textContent).toBe("17 Dec 2026, 15:07");
  });

  it("a dubbed video saved at the same time reads the same", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    videos.rows = [{ folder: "C:\\V\\Pilot", video: null, project: "Pilot", voices: [], lengthMs: 1000, dubbedMs: AT }];
    render(<App platform={{ ...d.platform, videos }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Library" }));
    const [row] = await screen.findAllByRole("row");
    expect(cellUnder(row, "Saved").textContent).toBe(dateTime(AT));
  });
});

describe("A Size column in both tables (DUB-51)", () => {
  it("Projects: after Length, the project folder's size", async () => {
    const d = desktop();
    d.projects.rows = [
      { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: AT, state: "ready", percent: null, sizeBytes: 357_564_416 },
      { id: "q", name: "Old", lengthMs: 60_000, editedMs: AT - 1, state: "ready", percent: null },
    ];
    render(<App platform={d.platform} />);
    await screen.findByText("Pilot", { selector: "[data-name]" });
    expect(heads().indexOf("Size")).toBe(heads().indexOf("Length") + 1);
    const [pilot, old] = document.querySelectorAll(".tr[data-project]");
    expect(cellUnder(pilot, "Size").textContent).toBe("341 MB");
    expect(cellUnder(old, "Size").textContent).toBe("");
  });

  it("Dubbed videos: after Length, the export folder's size", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    videos.rows = [{ folder: "C:\\V\\Pilot", video: null, project: "Pilot", voices: [], lengthMs: 1000, dubbedMs: AT, sizeBytes: 1_288_490_189 }];
    render(<App platform={{ ...d.platform, videos }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Library" }));
    const [row] = await screen.findAllByRole("row");
    expect(heads().indexOf("Size")).toBe(heads().indexOf("Length") + 1);
    expect(cellUnder(row, "Size").textContent).toBe("1.2 GB");
  });

  it("sizes read like File Explorer's: 1 KB is 1024 bytes, one decimal under 10", () => {
    expect([size(0), size(512), size(12 * 1024), size(3.4 * 1024 ** 2), size(340 * 1024 ** 2), size(1.2 * 1024 ** 3)])
      .toEqual(["0 B", "512 B", "12 KB", "3.4 MB", "340 MB", "1.2 GB"]);
    expect([size(null), size(undefined)]).toEqual(["", ""]);
  });
});

describe("Projects still fits the smallest window with Size and the full date (DUB-51)", () => {
  it("at 960 px with the sidebar open, the columns at their narrowest fit, so the row's buttons aren't cut off", async () => {
    const { COLS } = await import("../../client/ui/src/features/projects/ProjectsView");
    const widths = String(COLS.gridTemplateColumns).replace(/minmax\((\d+)px, [^)]+\)/g, "$1px").split(" ").map((w) => parseInt(w, 10));
    // 960 window - 200 sidebar - 1 border - 24 row padding.
    const room = 960 - 200 - 1 - 24;
    expect(widths.reduce((a, b) => a + b, 0) + (widths.length - 1) * COLS.columnGap).toBeLessThanOrEqual(room);
  });
});

// Jakub, 20 Dec 13:49: "rename "Dubbed videos" to "Library"".
describe("Dubbed videos is called Library (DUB-51)", () => {
  it("in the sidebar, its heading and its table, and the old name is gone", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    videos.rows = [{ folder: "C:\\V\\Pilot", video: null, project: "Pilot", voices: [], lengthMs: 1000, dubbedMs: AT }];
    render(<App platform={{ ...d.platform, videos }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Library" }));
    expect(await screen.findByRole("heading", { name: "Library" })).toBeTruthy();
    expect(screen.getByRole("table", { name: "Library" })).toBeTruthy();
    expect(screen.getByRole("searchbox", { name: "Search library" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("Dubbed videos");
  });
});
