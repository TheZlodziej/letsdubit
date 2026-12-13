// AC8: only UI adapters may import the desktop shell (Tauri).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const uiSrc = resolve(__dirname, "../../client/ui/src");
const SHELL_IMPORT = /from\s+["']@tauri-apps\/|import\(\s*["']@tauri-apps\/|require\(\s*["']@tauri-apps\//;

export function shellImportViolations(files: Record<string, string>): string[] {
  return Object.entries(files)
    .filter(([path]) => !path.replaceAll("\\", "/").startsWith("adapters/"))
    .filter(([, text]) => SHELL_IMPORT.test(text))
    .map(([path]) => `dependency rule: ${path} imports @tauri-apps outside client/ui/src/adapters/`);
}

function sourceFiles(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) Object.assign(out, sourceFiles(full));
    else if (/\.(ts|tsx|js|jsx)$/.test(name)) out[relative(uiSrc, full).split(sep).join("/")] = readFileSync(full, "utf8");
  }
  return out;
}

describe("UI dependency rule", () => {
  it("client/ui/src exists", () => {
    expect(existsSync(uiSrc), `${uiSrc} is missing`).toBe(true);
  });

  it("no file outside adapters/ imports @tauri-apps", () => {
    const found = existsSync(uiSrc) ? shellImportViolations(sourceFiles(uiSrc)) : [];
    expect(found, found.join("\n")).toEqual([]);
  });

  it("reports the offending file by path", () => {
    const found = shellImportViolations({
      "adapters/tauri/backend.ts": 'import { invoke } from "@tauri-apps/api/core";',
      "features/start/StartScreen.tsx": 'import { invoke } from "@tauri-apps/api/core";',
    });
    expect(found).toEqual([
      "dependency rule: features/start/StartScreen.tsx imports @tauri-apps outside client/ui/src/adapters/",
    ]);
  });
});
