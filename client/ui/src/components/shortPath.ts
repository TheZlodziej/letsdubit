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

/** A folder's path of at most `max` characters: its disk, the folders after it that fit, "…" and its last folder:
 *  "C:\\Users\\…\\projects" (DUB-222). */
export function cutPath(path: string, max: number): string {
  if (path.length <= max) return path;
  const sep = path.includes("\\") ? "\\" : "/";
  const folders = path.split(sep);
  const last = folders.pop()!;
  const end = `…${sep}${last}`;
  let start = "";
  for (const f of folders) {
    if (start.length + f.length + 1 + end.length > max) break;
    start += f + sep;
  }
  return start + end;
}
