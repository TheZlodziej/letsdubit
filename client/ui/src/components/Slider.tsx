import { useRef, type CSSProperties, type InputHTMLAttributes } from "react";

/** A slider with the part before the handle in the accent colour. */
export function Slider({ min = 0, max = 100, value, style, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "min" | "max" | "value"> & { min?: number; max?: number; value: number }) {
  const part = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  // The handle is 16 wide, so its middle goes from 8 px in to 8 px before the end.
  const at = `calc(${part * 100}% + ${8 - part * 16}px)`;
  // A touch moves it at once; when the browser makes it a scroll, it goes back to where it was (DUB-216).
  const from = useRef<number | null>(null);
  const back = (el: HTMLInputElement) => {
    if (from.current === null) return;
    const was = String(from.current);
    from.current = null;
    if (el.value === was) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, was);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return <input type="range" min={min} max={max} value={value} {...rest}
    onPointerDown={(e) => { from.current = e.pointerType === "touch" ? value : null; rest.onPointerDown?.(e); }}
    onPointerUp={(e) => { from.current = null; rest.onPointerUp?.(e); }}
    onPointerCancel={(e) => { back(e.currentTarget); rest.onPointerCancel?.(e); }} style={{ ...style, "--at": at } as CSSProperties} />;
}
