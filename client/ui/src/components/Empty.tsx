import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/** What a list says when there is nothing in it yet. */
export function Empty({ icon, title, children, action }: { icon?: IconName; title?: string; children?: ReactNode; /** A button that helps. */ action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <Icon name={icon} size={40} />}
      {title && <strong>{title}</strong>}
      {children && <span>{children}</span>}
      {action}
    </div>
  );
}
