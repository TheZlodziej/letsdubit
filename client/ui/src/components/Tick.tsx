/** The box that ticks everything in a list: filled when all are, a dash when some are. */
export function TickAll({ label, all, some, onChange }: { label: string; all: boolean; some: boolean; onChange: (on: boolean) => void }) {
  return <input type="checkbox" aria-label={label} checked={all} ref={(el) => { if (el) el.indeterminate = some && !all; }} onChange={(e) => onChange(e.target.checked)} />;
}
