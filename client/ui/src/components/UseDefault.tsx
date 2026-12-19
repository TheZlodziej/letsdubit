import { Icon } from "./Icon";

/** Puts a field back to its default: always this square icon button, named "Use default" (Jakub, 19 Dec). */
export function UseDefault({ onClick, disabled = false }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="btn icon-btn" aria-label="Use default" title="Use default" disabled={disabled} onClick={onClick}>
      <Icon name="revert" size={14} />
    </button>
  );
}
