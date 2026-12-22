/** The two curves in the accent colour in the corner of the screens you start from. */
export function Glow() {
  return (
    <svg className="glow" viewBox="0 0 520 360" preserveAspectRatio="none" aria-hidden="true">
      <path d="M520 0C430 170 250 290 0 360h520z" fill="currentColor" opacity=".07" />
      <path d="M520 130C450 250 330 320 190 360h330z" fill="currentColor" opacity=".09" />
    </svg>
  );
}
