// Replaces a branch's desktop release with new files (DUB-170): the old one stays until the new one is complete.
//   node scripts/publish-release.mjs <dir>   env GH_REPO, GH_TOKEN, TAG, TITLE, NOTES, SHA
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { argv, env } from "node:process";
import { fileURLToPath } from "node:url";

const UPLOADS = 3;
const PUBLISHES = 5;

/** `gh` runs GitHub's CLI with these arguments: what it prints, or an error. */
export async function publish({ gh, repo, tag, title, notes, sha, files, latest, wait }) {
  // A name of its own: a draft called as the release that's still there couldn't be told apart from it.
  const next = `${tag}-next`;
  // Right after a change GitHub can still answer with the list from before it, so what is there is asked anew each time.
  const releases = (name) => JSON.parse(gh(["api", `repos/${repo}/releases?per_page=100`])).filter((r) => r.tag_name === name);
  const remove = (name) => releases(name).forEach((r) => gh(["api", "-X", "DELETE", `repos/${repo}/releases/${r.id}`]));
  const again = async (times, step) => {
    for (let n = 1; ; n++) {
      try {
        return await step();
      } catch (e) {
        if (n === times) throw e;
        console.log(`${e.message}. Trying again.`);
        await wait(n);
      }
    }
  };

  const draft = await again(UPLOADS, async () => {
    remove(next);
    gh(["release", "create", next, ...files.map((f) => f.path), "--draft", "--target", sha, "--title", title, "--notes", notes]);
    return again(PUBLISHES, () => {
      const [made] = releases(next);
      if (!made) throw new Error("The draft isn't there");
      const missing = files.filter((f) => !made.assets.some((a) => a.name === f.name && a.size === f.size && a.state === "uploaded"));
      if (missing.length) throw new Error(`Not uploaded: ${missing.map((f) => f.name).join(", ")}`);
      return made;
    });
  });

  await again(PUBLISHES, () => remove(tag));
  // A tag that stays keeps its old commit. There is none the first time.
  await again(PUBLISHES, () => {
    const tags = JSON.parse(gh(["api", `repos/${repo}/git/matching-refs/tags/${tag}`]));
    if (tags.some((t) => t.ref === `refs/tags/${tag}`)) gh(["api", "-X", "DELETE", `repos/${repo}/git/refs/tags/${tag}`]);
  });
  await again(PUBLISHES, () => gh(["api", "-X", "PATCH", `repos/${repo}/releases/${draft.id}`, "-f", `tag_name=${tag}`, "-f", `target_commitish=${sha}`,
    "-F", "draft=false", "-F", `prerelease=${!latest}`, "-f", `make_latest=${latest}`]));
}

function runGh(args) {
  const { status, stdout, stderr, error } = spawnSync("gh", args, { encoding: "utf8", maxBuffer: 1 << 26 });
  if (error) throw error;
  if (status !== 0) throw new Error(stderr.trim() || `gh ${args[0]} failed`);
  return stdout;
}

if (argv[1] && fileURLToPath(import.meta.url) === argv[1]) {
  const dir = argv[2];
  const { GH_REPO: repo, TAG: tag, TITLE: title, NOTES: notes, SHA: sha } = env;
  if (!dir || !repo || !tag || !title || !notes || !sha) throw new Error("Needs a folder and GH_REPO, TAG, TITLE, NOTES and SHA");
  const files = readdirSync(dir).map((name) => ({ name, path: join(dir, name), size: statSync(join(dir, name)).size }));
  await publish({ gh: runGh, repo, tag, title, notes, sha, files, latest: tag === "desktop-latest", wait: (n) => new Promise((r) => setTimeout(r, n * 5000)) });
  console.log(`Published ${tag}: ${files.map((f) => f.name).join(", ")}`);
}
