// DUB-29 (Jakub, 17 Dec 12:29): a line with no character showed "Nobody" in some places and "Unassigned" in others.
// "Can you switch to unassigned (all the instances)".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { inEnglish } from "./fakes/inEnglish";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const editor = inEnglish(readFileSync(resolve(__dirname, "../../client/ui/src/features/projects/EditorScreen.tsx"), "utf8"));

describe("A line with no character is called Unassigned everywhere (DUB-29)", () => {
  it("the line editor never calls it Nobody or says it's said by nobody", () => {
    expect(editor).not.toMatch(/"Nobody"|said by nobody/);
  });

  it("the line list, the cut list and the Character picker say Unassigned", () => {
    expect(editor.match(/\?\? "Unassigned"/g)?.length).toBe(2);
    expect(editor).toMatch(/\{ value: "", label: "Unassigned"/);
  });

  it("removing a character says its lines become Unassigned, shown as a role with its grey square", () => {
    expect(editor.match(/tWith\("editor\.(their_lines|says_lines)", \{[^\n]*unassigned: <RoleTag \/>/g)?.length).toBe(2);
    expect(css).toMatch(/\.role-tag\{[^}]*display:inline-flex/);
    // "maybe add like a darker background too? right now its not matching the text (because its little bigger than
    // the rest of the text)" (Jakub, 17 Dec 12:35): since DUB-81 only the square and the name, on the text's own line and size.
    const rule = css.match(/\.role-tag\{[^}]*\}/)?.[0] ?? "";
    expect(rule).not.toMatch(/font-size|line-height|padding|border/);
    expect(rule).toMatch(/vertical-align:bottom/);
    expect(css).toMatch(/\.role-tag>\.menu-swatch\{[^}]*width:10px;height:10px/);
  });
});
