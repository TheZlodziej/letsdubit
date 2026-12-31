// DUB-201: the installers register the links that open the app; the page and the app use the same name for them.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { partyLink } from "../../client/ui/src/features/join/partyLink";

const read = (path: string) => readFileSync(resolve(__dirname, "../../client/desktop/src-tauri", path), "utf8");

it("the installers register the scheme the page opens and the app looks for", () => {
  const { schemes } = JSON.parse(read("tauri.conf.json")).plugins["deep-link"].desktop;
  expect(schemes).toEqual(["letsdubit"]);
  expect(partyLink({ code: null, server: "wss://a.b" })).toMatch(/^letsdubit:\/\//);
  expect(read("src/party_links.rs")).toContain('"letsdubit://"');
});

it("a link that opens the app has a place to wait before setup runs", () => {
  const main = read("src/main.rs");
  const kept = main.indexOf("party_links::Opened::default()");
  expect(kept).toBeGreaterThan(-1);
  expect(main.slice(0, kept)).not.toContain(".setup(|app| {");
});
