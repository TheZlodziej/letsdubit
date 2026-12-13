import { useEffect, useRef } from "react";

/** Asked when you leave Settings with changes you have not saved. */
export function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const stay = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    stay.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onStay(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onStay]);
  return (
    <div className="overlay">
      <div role="alertdialog" aria-modal="true" aria-labelledby="leave-h" aria-describedby="leave-p" className="dialog">
        <h2 id="leave-h" className="dialog-h">Leave without saving?</h2>
        <p id="leave-p" className="dialog-p">Your changes to Settings will be lost.</p>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onLeave}>Leave without saving</button>
          <button ref={stay} type="button" className="btn pri" onClick={onStay}>Keep editing</button>
        </div>
      </div>
    </div>
  );
}
