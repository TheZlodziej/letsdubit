// DUB-199: the README's pictures, files and headings it links to are there.
import { existsSync, readdirSync, readFileSync } from "node:fs";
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

// DUB-211, Jakub, 1 Jan: nothing said that only the host needs the app, and phone pictures passed for the desktop app.
it("the README says that only the host needs the app before it says how to play", () => {
  const text = readFileSync(resolve(root, "README.md"), "utf8");
  const said = text.indexOf("Only the host installs the app.");
  expect(said).toBeGreaterThan(0);
  expect(said).toBeLessThan(text.indexOf("## How to play"));
});

it("recording on a computer and on a phone have their own headings and pictures", () => {
  const text = readFileSync(resolve(root, "README.md"), "utf8");
  const part = (from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to));
  const [computer, phone] = [part("#### On a computer", "#### On a phone"), part("#### On a phone", "### 4. Watch it")];
  expect(computer).toContain("docs/images/browser.webp");
  expect(computer).not.toContain("phone.webp");
  expect(phone).toContain("docs/images/phone.webp");
});

it("every picture in docs/images is one that pnpm screenshots takes", () => {
  const takes = readFileSync(resolve(root, "tools/screenshots/take.mjs"), "utf8");
  for (const file of readdirSync(resolve(root, "docs/images"))) expect(takes, file).toContain(`draw("${file.replace(".webp", "")}"`);
});
