// Regression, 19 Dec (DUB-35, PR 10): CI failed on macOS and Linux with "could not find native static library
// `sherpa-onnx-c-api`". rust-cache deletes every file under target/ outside Cargo's own folders but keeps the
// folders, so sherpa-onnx-sys's build script took the emptied target/sherpa-onnx-prebuilt/<archive>/lib for a
// finished download whenever it ran again (here: new dependencies changed the cache key).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

const steps = (file: string, job: string): any[] =>
  (parse(readFileSync(resolve(__dirname, "../..", file), "utf8")) as any).jobs[job].steps;

describe("sherpa-onnx download after a cache restore", () => {
  for (const [file, job] of [[".github/workflows/ci.yml", "test"], [".github/workflows/desktop-release.yml", "build"]]) {
    it(`${file} drops the emptied download right after restoring the Rust cache`, () => {
      const s = steps(file, job);
      const cache = s.findIndex((x) => String(x.uses).startsWith("Swatinem/rust-cache"));
      expect(cache).toBeGreaterThan(-1);
      expect(s[cache + 1]?.run).toBe("rm -rf target/sherpa-onnx-prebuilt");
      expect(s[cache + 1]?.shell).toBe("bash");
    });
  }
});
