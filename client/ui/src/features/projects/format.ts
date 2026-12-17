/** 1_325_000 gives "22:05"; an hour or more gives "1:02:05". */
export function length(ms: number | null): string {
  if (ms === null) return "";
  const s = Math.round(ms / 1000);
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Just now", "5 min ago", "Today", "Yesterday", "Dec 2", "Nov 28, 2025". */
export function edited(at: number, now = Date.now()): string {
  const ago = now - at;
  if (ago < 60_000) return "Just now";
  if (ago < 3_600_000) return `${Math.floor(ago / 60_000)} min ago`;
  const day = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  const d = new Date(at);
  const md = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === new Date(now).getFullYear() ? md : `${md}, ${d.getFullYear()}`;
}

/** The longest project name (as the core checks it). */
export const NAME_MAX = 80;

/** A video's title or file name made into a project name: one line, at most 80 characters. */
export function fitName(raw: string): string {
  const one = raw.replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();
  const chars = [...one];
  return chars.length <= NAME_MAX ? one : `${chars.slice(0, NAME_MAX - 1).join("").trimEnd()}…`;
}

/** When a dubbed video was saved: "17 Dec 2026, 15:07" (Jakub, 17 Dec 15:17). */
export function savedAt(at: number): string {
  const d = new Date(at);
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getDate()} ${month} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}
