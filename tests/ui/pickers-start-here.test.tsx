// DUB-58, Jakub, 20 Dec 19:09: "make file explorers (e.g. from selecting projects directory) start in currently selectex directory".
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { ExportScreen } from "../../client/ui/src/features/export/ExportScreen";
import { desktop, FakeExport, FakePicker } from "./fakes/platform";
import { openSettings } from "./fakes/settings";

afterEach(cleanup);
const change = (what: string) => fireEvent.click(screen.getByRole("button", { name: `Change ${what}` }));

describe("Folder pickers open at the folder in use (DUB-58)", () => {
  it("Settings: Change opens at the projects folder", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await openSettings("Storage");
    await screen.findByText(d.projects.where);
    change("Projects folder");
    await waitFor(() => expect(d.picker.folderAsks).toEqual([{ title: "Projects folder", start: d.projects.where }]));
  });

  it("Export: Change opens at the export folder, then at the one just picked", async () => {
    const exporter = new FakeExport();
    const picker = new FakePicker();
    render(<ExportScreen project="a" exporter={exporter} picker={picker} />);
    await screen.findByText("812 MB");
    change("the export folder");
    await waitFor(() => expect((screen.getByLabelText("Export folder") as HTMLInputElement).value).toBe("D:\\Dubbing"));
    change("the export folder");
    await waitFor(() => expect(picker.folderAsks).toEqual([
      { title: "Export folder", start: "C:\\Users\\Jakub\\Videos\\Let's dub it!" },
      { title: "Export folder", start: "D:\\Dubbing" },
    ]));
  });
});
