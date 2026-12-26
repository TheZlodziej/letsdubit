// DUB-170: an upload that timed out left no release at all, as the old one was deleted first.
// @ts-expect-error: a plain .mjs script, run by node in the workflow
import { publish } from "../../scripts/publish-release.mjs";

const FILES = [{ path: "dist/a.exe", name: "a.exe", size: 10 }, { path: "dist/latest.json", name: "latest.json", size: 2 }];
type Release = { id: number; tag_name: string; draft: boolean; target_commitish: string; prerelease?: boolean; assets: { name: string; size: number; state: string }[] };

/** GitHub, as far as the script uses it. `fails`: what goes wrong, by the call's place among those of its kind. */
function github(fails: { upload?: number[]; cut?: number[]; publish?: number[]; tag?: number[] } = {}) {
  const old: Release = { id: 1, tag_name: "desktop-latest", draft: false, target_commitish: "old", assets: [{ name: "a.exe", size: 9, state: "uploaded" }] };
  const g = { releases: [old] as Release[], tags: new Map([["desktop-latest", "old"]]), uploads: 0, publishes: 0, untags: 0, waits: 0 };
  const gh = (args: string[]): string => {
    if (args[0] === "release" && args[1] === "create") {
      const n = ++g.uploads;
      const at = (flag: string) => args[args.indexOf(flag) + 1];
      expect(args).toContain("--draft");
      // As gh does, a draft whose upload failed may stay behind.
      const assets = FILES.map((f) => ({ name: f.name, size: f.size, state: "uploaded" }));
      if (fails.cut?.includes(n)) assets.pop();
      g.releases.push({ id: 10 + n, tag_name: args[2], draft: true, target_commitish: at("--target"), assets: fails.upload?.includes(n) ? [] : assets });
      if (fails.upload?.includes(n)) throw new Error("HTTP 408");
      return "";
    }
    expect(args[0]).toBe("api");
    const path = args.find((a) => a.startsWith("repos/"))!.replace("repos/o/r/", "");
    const method = args.includes("-X") ? args[args.indexOf("-X") + 1] : "GET";
    if (method === "GET") return JSON.stringify(path.startsWith("git/") ? [...g.tags.keys()].map((t) => ({ ref: `refs/tags/${t}` })) : g.releases);
    const id = Number(path.split("/")[1]);
    if (method === "DELETE" && path.startsWith("releases/")) { g.releases = g.releases.filter((r) => r.id !== id); return ""; }
    if (method === "DELETE") {
      const tag = path.replace("git/refs/tags/", "");
      if (fails.tag?.includes(++g.untags)) throw new Error("HTTP 502");
      expect(g.tags.delete(tag)).toBe(true);
      return "";
    }
    if (fails.publish?.includes(++g.publishes)) throw new Error("HTTP 502");
    const fields = Object.fromEntries(args.filter((a) => a.includes("=")).map((a) => a.split("=")));
    const r = g.releases.find((x) => x.id === id)!;
    Object.assign(r, { tag_name: fields.tag_name, draft: fields.draft === "true", prerelease: fields.prerelease === "true", latest: fields.make_latest });
    // An existing tag keeps its commit.
    if (!g.tags.has(r.tag_name)) g.tags.set(r.tag_name, fields.target_commitish);
    return "";
  };
  const run = (tag = "desktop-latest") => publish({ gh, repo: "o/r", tag, title: "App", notes: "New", sha: "new", files: FILES, latest: tag === "desktop-latest", wait: async () => { g.waits++; } });
  const shown = () => g.releases.filter((r) => !r.draft);
  return { g, run, shown, old };
}

describe("Publishing a release", () => {
  it("replaces the old one, at the new commit, and leaves no draft", async () => {
    const { g, run } = github();
    await run();
    expect(g.releases).toHaveLength(1);
    expect(g.releases[0]).toMatchObject({ tag_name: "desktop-latest", draft: false, prerelease: false, latest: "true" });
    expect(g.tags.get("desktop-latest")).toBe("new");
  });

  it("makes dev's a pre-release that isn't the latest, also when there was none", async () => {
    const { g, run, old } = github();
    await run("desktop-dev");
    expect(g.releases).toContain(old);
    expect(g.releases[1]).toMatchObject({ tag_name: "desktop-dev", draft: false, prerelease: true, latest: "false" });
  });

  it("tries an upload that failed again, and deletes what it left", async () => {
    const { g, run, shown } = github({ upload: [1, 2] });
    await run();
    expect(g.uploads).toBe(3);
    expect(g.releases).toEqual(shown());
    expect(g.tags.get("desktop-latest")).toBe("new");
  });

  it("keeps the old one when no upload works", async () => {
    const { g, run, shown, old } = github({ upload: [1, 2, 3] });
    await expect(run()).rejects.toThrow("HTTP 408");
    expect(shown()).toEqual([old]);
    expect(g.tags.get("desktop-latest")).toBe("old");
  });

  it("doesn't take a draft with a file missing", async () => {
    const { run, shown, old } = github({ cut: [1, 2, 3] });
    await expect(run()).rejects.toThrow("latest.json");
    expect(shown()).toEqual([old]);
  });

  it("tries to publish again once the old one is gone", async () => {
    const { g, run, shown } = github({ publish: [1, 2, 3, 4], tag: [1] });
    await run();
    expect(shown()).toHaveLength(1);
    expect(g.tags.get("desktop-latest")).toBe("new");
  });

  it("deletes the draft and the tag that a run before it left", async () => {
    const { g, run } = github();
    // It had deleted the old release, not its tag.
    g.releases = [{ id: 5, tag_name: "desktop-latest-next", draft: true, target_commitish: "x", assets: [] }];
    await run();
    expect(g.releases).toHaveLength(1);
    expect(g.tags.get("desktop-latest")).toBe("new");
  });
});
