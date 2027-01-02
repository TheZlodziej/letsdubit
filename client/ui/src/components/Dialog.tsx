import { useId, useRef, type FormEvent, type ReactNode, type Ref } from "react";
import { Icon, type IconName } from "./Icon";
import { useEscape } from "./useEscape";
import { useModal } from "./useModal";
import { t } from "../language";

const KINDS = {
  /** Deletes something. */
  delete: ["trash", "--err"],
  /** Ends something, or loses what isn't saved. */
  warn: ["warning", "--warn"],
  failed: ["error", "--err"],
  ask: ["info", "--link"],
  done: ["success", "--ok"],
  working: ["working", "--link"],
} as const satisfies Record<string, [IconName, string]>;

export type DialogKind = keyof typeof KINDS;

/** The words, or a name with the words around it: a name too long for the line is cut, never the words. */
export type DialogTitle = string | readonly [before: string, name: string, after: string];

interface Props {
  /** What the dialog is about: one of the kinds, or a form's own icon. */
  kind: DialogKind | { icon: IconName };
  title: DialogTitle;
  children?: ReactNode;
  /** Under the text: a field, a list or a bar. */
  extra?: ReactNode;
  /** The main button comes last. */
  actions?: ReactNode;
  /** Close and Escape. Without it the dialog stays until its work is done. */
  onClose?: () => void;
  size?: "wide" | "large";
  role?: "dialog" | "alertdialog";
  /** Covers only the screen it's in, not the whole app. */
  pane?: boolean;
  onSubmit?: (e: FormEvent) => void;
  /** Over all of it, which turns grey: only Close can be used. */
  cover?: ReactNode;
}

/** Every question, form and progress window: an icon for its kind, the title, Close, the text, then the buttons. */
export function Dialog({ kind, title, children, extra, actions, onClose, size, role = "dialog", pane = false, onSubmit, cover }: Props) {
  const id = useId();
  const box = useRef<HTMLElement>(null);
  useEscape(onClose ?? null, !onClose);
  useModal(box, !pane);
  const [icon, colour] = typeof kind === "string" ? KINDS[kind] : [kind.icon, "--link"];
  const whole = typeof title === "string" ? title : title.join("");
  const Box = onSubmit ? "form" : "div";
  return (
    <div className={pane ? "ed-busy" : "overlay"}>
      <Box ref={box as Ref<HTMLFormElement & HTMLDivElement>} tabIndex={-1} role={role} aria-modal={!pane} aria-labelledby={`${id}h`} aria-describedby={children ? `${id}p` : undefined}
        className={size ? `dialog dialog-${size}` : "dialog"} onSubmit={onSubmit}>
        <div className="dialog-top">
          <span className="row" style={{ color: `var(${colour})` }}><Icon name={icon} size={22} /></span>
          {/* One line, whole on hover (Jakub, 22 Dec 18:50). */}
          <h2 id={`${id}h`} className="dialog-h" title={whole} aria-label={whole}>
            {typeof title === "string" ? <span className="cut">{title}</span> : <>{title[0]}<span className="cut">{title[1]}</span>{title[2]}</>}
          </h2>
          {onClose && <button type="button" className="tp" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}><Icon name="close" /></button>}
        </div>
        {/* In a big form only this scrolls. */}
        <div className="dialog-body" inert={!!cover}>
          {children && <div id={`${id}p`} className="dialog-p">{children}</div>}
          {extra}
        </div>
        {actions && <div className="dialog-actions" inert={!!cover}>{actions}</div>}
        {cover}
      </Box>
    </div>
  );
}

/** The bar in a dialog, and on Result while it exports, with its percentage. */
export function DialogProgress({ percent, label }: { percent: number; label: string }) {
  return (
    <div className="bar-row">
      <progress max={100} value={percent} aria-label={label} />
      <span className="mono" data-percent>{percent}%</span>
    </div>
  );
}
