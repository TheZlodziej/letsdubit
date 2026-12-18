// Lobby codes as players type them: "kxr 428", "KXR-428" and "kxr428" are the same code.
// Same rules as shared/protocol (rules.rs): 3 letters without I and O, 3 digits without 0 and 1.

const CODE = /^[A-HJ-NP-Z]{3}[2-9]{3}$/;

/** "KXR-428" for a valid code, null otherwise. */
export function formatCode(typed: string): string | null {
  const c = typed.replace(/[\s-]/g, "").toUpperCase();
  return CODE.test(c) ? `${c.slice(0, 3)}-${c.slice(3)}` : null;
}
