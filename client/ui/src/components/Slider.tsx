import type { CSSProperties, InputHTMLAttributes } from "react";

/** A slider with the part before the handle in the accent colour. */
export function Slider({ min = 0, max = 100, value, style, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "min" | "max" | "value"> & { min?: number; max?: number; value: number }) {
  const part = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  // The handle is 16 wide, so its middle goes from 8 px in to 8 px before the end.
  const at = `calc(${part * 100}% + ${8 - part * 16}px)`;
  return <input type="range" min={min} max={max} value={value} {...rest} style={{ ...style, "--at": at } as CSSProperties} />;
}
