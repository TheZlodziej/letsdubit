// What Vite gives (the build), so nothing else of it is needed here.
interface ImportMeta {
  glob<T>(files: string, options: { eager: true; import: "default" }): Record<string, T>;
}
