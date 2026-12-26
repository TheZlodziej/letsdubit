import { t } from "../../language";
const HOSTS = ["youtu.be", "www.youtu.be", "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"];
/** Every link the app takes (`client/core/src/youtube.rs`); each * is a letter of the video's id. */
const LINKS = HOSTS.flatMap((host) => (host.endsWith("youtu.be") ? [""] : ["watch?v=", "shorts/", "live/", "embed/"]).map((path) => `${host}/${path}${"*".repeat(11)}`))
  .flatMap((link) => ["https://", "http://", ""].map((start) => start + link));

/** What's wrong with a link being typed: "" while it is one or can still become one. Looking it up says the rest. */
export function linkProblem(text: string): string {
  // Other things may come before the id ("watch?feature=share&v=…").
  const typed = text.trim().replace(/(\/watch\?)(?:(?!v=)[^&#]*(?:&|$))+/, "$1");
  const fits = (link: string) => [...typed.slice(0, link.length)].every((c, i) => (link[i] === "*" ? /[\w-]/.test(c) : link[i] === c.toLowerCase()))
    && /^([/?#&]|$)/.test(typed.slice(link.length));
  return LINKS.some(fits) ? "" : t("new.bad_link");
}
