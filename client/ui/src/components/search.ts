/** As it's searched: small letters without accents, so "zolc" finds "Żółć". As long as `text`, for what marks the letters found. */
const plain = (text: string) => [...text.normalize("NFC")].map((c) => {
  // ł is a letter of its own in Unicode, not an l with a mark.
  const letter = c === "ł" || c === "Ł" ? "l" : c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return letter.length === c.length ? letter : c;
}).join("");

const words = (query: string) => plain(query).trim().split(/\s+/);

/** Whether every word of `query` is in one of `texts`, in any order (DUB-217). */
export function found(query: string, ...texts: string[]): boolean {
  const all = texts.map(plain);
  return words(query).every((word) => all.some((text) => text.includes(word)));
}

/** As `found`, but a word can also be how one of the words in `also` starts. */
export function foundAlso(query: string, text: string, also: string): boolean {
  const [name, other] = [plain(text), ` ${plain(also)}`];
  return words(query).every((word) => name.includes(word) || other.includes(` ${word}`));
}

/** Where `query` is in `text`, or -1. */
export const foundAt = (query: string, text: string) => (query ? plain(text).indexOf(plain(query)) : -1);
