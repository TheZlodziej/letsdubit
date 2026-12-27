/** How loud the microphone is, 0 to 1. */
export function Meter({ level, label, segments }: { level: number; label: string; segments: number }) {
  const lit = Math.round(Math.min(1, Math.max(0, level)) * segments);
  return (
    <div className="meter" role="img" aria-label={label}>
      {Array.from({ length: segments }, (_, k) => <span key={k} className={k < lit ? "on" : undefined} />)}
    </div>
  );
}
