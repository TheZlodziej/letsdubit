import { VIDEO_EXTENSIONS } from "../../ports";
import { number, language } from "../../language";
import { cleanName } from "../profile/rules";

/** 1_325_000 gives "22:05"; an hour or more gives "1:02:05". */
export function length(ms: number | null): string {
  if (ms === null) return "";
  const s = Math.round(ms / 1000);
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Whether a project can be made of the file, by its name. */
export const isVideo = (path: string) => VIDEO_EXTENSIONS.includes(fileName(path).split(".").pop()?.toLowerCase() ?? "");

/** The longest project name (as the core checks it). */
const NAME_MAX = 80;

/** A video's title or file name made into a project name: what isn't allowed left out, at most 80 characters. */
export function fitName(raw: string): string {
  const one = cleanName(raw);
  const chars = [...one];
  return chars.length <= NAME_MAX ? one : `${chars.slice(0, NAME_MAX - 1).join("").trimEnd()}…`;
}

/** When a project was edited or a video saved: "17 Dec 2026, 15:07" in both tables (Jakub, 17 Dec 15:17; DUB-51). */
export function dateTime(at: number): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  // With its day, as some languages write the month another way after one ("17 gru").
  const month = new Intl.DateTimeFormat(language(), { day: "numeric", month: "short" }).formatToParts(d).find((p) => p.type === "month")!.value;
  return `${d.getDate()} ${month} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Disk space as File Explorer shows it (1 KB = 1024 B): "512 B", "3.4 MB", "340 MB"; "" when not known (DUB-51). */
export function size(bytes: number | null | undefined): string {
  if (bytes == null) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let n = bytes, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  const shown = i === 0 || n >= 10 ? String(Math.round(n)) : number(n);
  return `${shown} ${units[i]}`;
}

/** A long file name cut before its extension, so it still says what kind of file it is: “Space Pirates, the….dubit” (DUB-222). */
export function shortFile(name: string, max = 52): string {
  const chars = [...name];
  if (chars.length <= max) return name;
  const dot = chars.lastIndexOf(".");
  const end = dot > 0 && chars.length - dot <= 10 ? chars.slice(dot).join("") : "";
  return `${chars.slice(0, max - end.length - 1).join("").trimEnd()}…${end}`;
}

/** A path's last part. */
export const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
