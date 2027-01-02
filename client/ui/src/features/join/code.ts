// Lobby codes as players type them: "kxr 428", "KXR-428" and "kxr428" are the same code.
// Same rules as shared/protocol (rules.rs): 3 letters without I and O, 3 digits without 0 and 1.

const CODE = /^[A-HJ-NP-Z]{3}[2-9]{3}$/;

/** "KXR-428" for a valid code, null otherwise. */
export function formatCode(typed: string): string | null {
  const c = typed.replace(/[\s-]/g, "").toUpperCase();
  return CODE.test(c) ? `${c.slice(0, 3)}-${c.slice(3)}` : null;
}

/** The code in pasted text: a join link (.../j/KXR-428), or a message with the code in it. Null without one. */
export function codeIn(text: string): string | null {
  const found = /\/j\/([a-z]{3}-?\d{3})(?![a-z0-9])/i.exec(text) ?? /(?<![a-z0-9])([a-z]{3}-\d{3})(?![a-z0-9])/i.exec(text);
  return formatCode(text) ?? (found && formatCode(found[1]));
}

/** A local party's link: it has no code (DUB-37). What a sentence put after it doesn't count (DUB-216). */
export const isLocalLink = (text: string) => /\/j\/local(?![a-z0-9-])\W*$/i.test(text.trim());
