// DUB-29 (Jakub, 17 Dec 12:29): a line with no character showed "Nobody" in some places and "Unassigned" in others.
// "Can you switch to unassigned (all the instances)".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const editor = readFileSync(resolve(__dirname, "../../client/ui/src/features/projects/EditorScreen.tsx"), "utf8");

describe("A line with no character is called Unassigned everywhere (DUB-29)", () => {
  it("the line editor never calls it Nobody or says it's said by nobody", () => {
    expect(editor).not.toMatch(/"Nobody"|said by nobody/);
  });

  it("the line list, the cut list and the Character picker say Unassigned", () => {
    expect(editor.match(/\?\? "Unassigned"/g)?.length).toBe(2);
    expect(editor).toMatch(/\{ value: "", label: "Unassigned"/);
  });

  it("removing a character says its lines become Unassigned, shown as a role with its grey square", () => {
    expect(editor.match(/become <RoleTag \/>/g)?.length).toBe(2);
    expect(css).toMatch(/\.role-tag\{[^}]*display:inline-flex/);
    expect(css).toMatch(/\.role-tag\{[^}]*font-weight:500/);
  });
});
