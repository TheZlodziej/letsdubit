// Jakub, 17 Dec 23:20: "the Delete line should be Remove line to stay consistent. Add consitency check to the workflow
// so this doesnt happen next time". One thing, one verb: menu labels may not name the same thing with two synonyms.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { inEnglish } from "./fakes/inEnglish";

const SRC = resolve(__dirname, "../../client/ui/src");
const SYNONYMS = [["Delete", "Remove"]];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

const labels = files(SRC).flatMap((f) => [...inEnglish(readFileSync(f, "utf8")).matchAll(/label: ["`]([^"`]+)["`]/g)].map((m) => m[1]));

describe("One name for one action (DUB-32)", () => {
  it("finds the menu labels", () => {
    expect(labels).toContain("Merge with next line");
  });

  // Jakub, 20 Dec 13:53-13:54: "library tab has "Show in folder" instead of "Reveal in file explorer"" and "The
  // options should alaways go Edit, Rename, ... (other options), Reveal in file explorer".
  // The menus' order (Edit, Rename, the rest, Reveal in File Explorer, a divider, Delete) is checked in projects.test.tsx and
  // dubbing-feedback.test.tsx.
  it("opening a folder is Reveal in File Explorer everywhere, never Show in folder", () => {
    for (const view of ["features/projects/ProjectsView.tsx", "features/home/LibraryViews.tsx"]) expect(readFileSync(join(SRC, view), "utf8")).toContain("label: revealLabel()");
    expect(labels).not.toContain("Show in folder");
  });

  // The test findings of 24 December, 111. Remove, Change video and Singleplayer are Jakub's words.
  it("one name each: Remove a player, Change video, Singleplayer (DUB-152)", () => {
    const text = files(SRC).map((f) => inEnglish(readFileSync(f, "utf8")).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "")).join("\n");
    expect(text).not.toMatch(/"Disconnect[" ]/);
    expect(text).not.toContain('"Replace"');
    expect(text).not.toContain("Dub alone");
  });

  // Jakub, 26 Dec, on the table of names: "Start/End is good", "Match original volume is nice", Saved, Move take start,
  // and "I dont like video being used instead of clips. these are clips."
  it("the names picked on 26 December, and clips stay clips (DUB-165)", () => {
    const text = files(SRC).map((f) => inEnglish(readFileSync(f, "utf8")).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "")).join("\n");
    expect(text).not.toMatch(/"Kept"|>[Kk]ept<|lines kept|Normalize loudness|>Take start<|label="(In|Out)"|>In</);
    for (const name of ["Match original volume", ">Move take start<", 'label="Start" keyName="I"', 'label="End" keyName="O"', '"Saved" : "Clips"']) expect(text).toContain(name);
    expect(readFileSync(join(SRC, "language/en.yaml"), "utf8")).toContain("All clips sent");
  });

  it("no thing is named with two verbs that mean the same", () => {
    const clashes: string[] = [];
    for (const group of SYNONYMS) {
      const used = new Map<string, Set<string>>();
      for (const l of labels) {
        const [verb, ...rest] = l.split(" ");
        const thing = rest.join(" ").toLowerCase();
        if (!group.includes(verb) || !thing) continue;
        used.set(thing, (used.get(thing) ?? new Set()).add(verb));
      }
      for (const [thing, verbs] of used) if (verbs.size > 1) clashes.push(`${[...verbs].join(" / ")} ${thing}`);
    }
    expect(clashes).toEqual([]);
  });
});
