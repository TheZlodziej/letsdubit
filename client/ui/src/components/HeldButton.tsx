import { useState, type ButtonHTMLAttributes } from "react";

/** A button that turns off once it did its work, such as Save: pressed with the keyboard it keeps the focus, off or not,
 *  until that moves on (DUB-217). */
export function HeldButton({ disabled, onClick, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const [held, setHeld] = useState(false);
  return (
    <button {...rest} disabled={disabled && !held} aria-disabled={(disabled && held) || undefined} onBlur={() => setHeld(false)}
      onClick={(e) => { if (disabled) return e.preventDefault(); setHeld(document.activeElement === e.currentTarget); onClick?.(e); }} />
  );
}
