import { resolve } from "node:path";
import { yamlFiles } from "../../client/ui/yaml";

const here = import.meta.dirname;
export default {
  root: here,
  cacheDir: resolve(here, "../../node_modules/.vite-screenshots"),
  plugins: [yamlFiles()],
  esbuild: { jsx: "automatic" as const },
  server: { port: 5199, strictPort: true, fs: { allow: [resolve(here, "../..")] } },
  // The stand-ins are made for tests: they only ask Vitest to tidy up after each one.
  resolve: { alias: { vitest: resolve(here, "vitest.ts"), "react-dom": resolve(here, "../../node_modules/react-dom"), react: resolve(here, "../../node_modules/react") } },
};
