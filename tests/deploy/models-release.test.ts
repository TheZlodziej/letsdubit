// DUB-56. Jakub, 20 Dec 18:12: "we just press download and it should download all of them from our repo". The
// Publish models workflow copies the files to the `models` release; it must copy exactly the files the app asks for.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const root = resolve(__dirname, "../..");
const core = readFileSync(resolve(root, "client/core/src/speech.rs"), "utf8");
const text = readFileSync(resolve(root, ".github/workflows/models-release.yml"), "utf8");
const workflow = parse(text) as any;
const run: string = workflow.jobs.publish.steps[0].run;

/** The app's model files: url and bytes, as `ModelFile` has them. */
const files = [...core.matchAll(/url: "([^"]+)",\s+bytes: ([\d_]+)/g)].map((m) => ({ url: m[1], bytes: m[2].replaceAll("_", "") }));
const MIRROR = "https://github.com/TheZlodziej/letsdubit/releases/download/models/";

describe("Publish models", () => {
  it("the app keeps its copy of every file on this repo's models release", () => {
    expect(core).toContain(`pub const MIRROR: &str = "${MIRROR}";`);
  });

  it("copies every file the app downloads that is published elsewhere, with the size the app expects", () => {
    const elsewhere = files.filter((f) => !f.url.startsWith(MIRROR));
    expect(elsewhere.length).toBe(4);
    for (const f of elsewhere) expect(run).toContain(`"${f.url} ${f.bytes}"`);
    // And nothing the app doesn't ask for.
    expect([...run.matchAll(/^\s+"https:\S+ \d+"$/gm)].length).toBe(elsewhere.length);
  });

  it("is started by hand, may write releases, and never becomes the latest release", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
    expect(workflow.permissions).toEqual({ contents: "write" });
    expect(run).toContain("gh release create models --latest=false");
    expect(run).not.toMatch(/--latest(?!=false)/);
  });
});
