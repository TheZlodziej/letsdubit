/**
 * A path of at most `max` characters: its drive (or first folder) and as much of its end as fits, with "…" between
 * (Jakub, 17 Dec 15:16: the "Saved to" note).
 */
export function shortPath(path: string, max = 60): string {
  if (path.length <= max) return path;
  const sep = path.includes("\\") ? "\\" : "/";
  const first = path.indexOf(sep, path.startsWith(sep) ? 1 : 0);
  const head = first > 0 && first < max / 3 ? path.slice(0, first + 1) : "";
  const keep = max - head.length - 1;
  return `${head}…${path.slice(path.length - keep)}`;
}
