// DUB-124: on a Mac, opening a .dubit file while the app was closed ended the app. macOS hands the file over before the
// app's setup has run, so what keeps it must be there from the start.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

it("a project file that opens the app has a place to wait before setup runs", () => {
  const main = readFileSync(resolve(__dirname, "../../client/desktop/src-tauri/src/main.rs"), "utf8");
  const kept = main.indexOf(".manage(project_files::Opened::default())");
  expect(kept).toBeGreaterThan(-1);
  expect(main.slice(0, kept)).not.toContain(".setup(|app| {");
});
