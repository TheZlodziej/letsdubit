// DUB-199: the README's pictures, files and headings it links to are there.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const slug = (heading: string) => heading.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-");

it.each(["README.md", "docs/development.md"])("%s links only to files and headings that exist", (file) => {
  const text = readFileSync(resolve(root, file), "utf8");
  const headings = [...text.matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1]));
  const links = [...text.matchAll(/\]\(([^)\s]+)\)|src="([^"]+)"/g)].map((m) => m[1] ?? m[2]).filter((l) => !/^https?:/.test(l));
  expect(links.length).toBeGreaterThan(0);
  for (const l of links) {
    if (l.startsWith("#")) expect(headings, l).toContain(l.slice(1));
    else expect(existsSync(resolve(root, file, "..", l)), l).toBe(true);
  }
});

it("the README says how to open the unsigned app on every system, and why it warns", () => {
  const text = readFileSync(resolve(root, "README.md"), "utf8");
  for (const h of ["### Why your computer warns you", "### Windows", "### macOS", "### Linux"]) expect(text).toContain(h);
});
