// Stops a release whose whisper.cpp only runs on processors like the build machine's (DUB-34): such an app crashed
// on a PC without AVX-512. Looks at every CMakeCache.txt, not at Cargo's folder names, which Cargo changes.
//   node scripts/check-speech-build.mjs target
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** What's wrong with the whisper.cpp built under `target`, or null. */
export function problem(target, platform = process.platform) {
  const files = existsSync(target) ? readdirSync(target, { recursive: true }).map(String).filter((f) => /(^|[\\/])CMakeCache\.txt$/.test(f)) : [];
  const caches = files.map((f) => ({ f, text: readFileSync(join(target, f), "utf8") })).filter((c) => /^GGML_NATIVE:/m.test(c.text));
  if (!caches.length) return `No whisper.cpp build found under ${target}`;
  for (const { f, text } of caches) {
    if (!/^GGML_NATIVE:\w+=OFF\r?$/m.test(text)) return `whisper.cpp is built only for this machine's processor: ${f}`;
    if (/^GGML_AVX512\w*:\w+=ON\r?$/m.test(text)) return `whisper.cpp needs AVX-512: ${f}`;
    // Like sherpa-onnx's Linux libraries, or the app closes while finding lines (DUB-117).
    if (platform === "linux" && !/^CMAKE_CXX_FLAGS:\w+=.*-D_GLIBCXX_USE_CXX11_ABI=0/m.test(text)) return `whisper.cpp clashes with sherpa-onnx (C++ strings): ${f}`;
  }
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const wrong = problem(process.argv[2] ?? "target");
  // ::error:: shows it on the run's page.
  console.log(wrong ? `::error::${wrong}` : "whisper.cpp runs on every processor with AVX2.");
  process.exit(wrong ? 1 : 0);
}
