/** A piece of a line; bold or not. */
export interface Words { text: string; bold: boolean }
export interface NewsBlock { kind: "heading" | "text" | "item"; words: Words[] }

/** Only the words: no HTML and no pictures, and a link is what it says, not where it goes. */
const plain = (s: string) => s
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, "")
  .replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
  .replace(/<(https?:[^>\s]+)>/g, "$1")
  .replace(/<\/?[a-z][^>]*>/gi, "")
  .replace(/`/g, "");

const words = (s: string): Words[] => s.replace(/__(\S|\S.*?\S)__/g, "**$1**").split(/\*\*(\S|\S.*?\S)\*\*/)
  .map((text, i) => ({ text: text.replace(/(^|[^\w*])([*_])(\S|\S[^*_]*\S)\2(?![\w*])/g, "$1$3"), bold: i % 2 === 1 }))
  .filter((w) => w.text);

/** What's new, from the Markdown of a GitHub description (DUB-146). A new line stays one, as on GitHub. */
export function newsBlocks(markdown: string): NewsBlock[] {
  const blocks: { kind: NewsBlock["kind"]; text: string }[] = [];
  let open = false;
  for (const line of plain(markdown).split(/\r?\n/)) {
    const [, marker = "", text] = line.match(/^\s*(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s?)?(.*?)\s*$/)!;
    if (!text || /^([-*_]\s*){3,}$/.test(line.trim())) { open = false; continue; }
    const kind = marker.startsWith("#") ? "heading" : /^([-*+]|\d)/.test(marker) ? "item" : "text";
    const last = blocks.at(-1);
    if (open && last && kind === "text") last.text += `\n${text}`;
    else blocks.push({ kind, text });
    open = kind !== "heading";
  }
  return blocks.map(({ kind, text }) => ({ kind, words: words(text) }));
}
