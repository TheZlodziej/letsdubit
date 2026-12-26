import { Component, type ReactNode } from "react";
import type { WindowPort } from "../ports";
import { Empty } from "./Empty";
import { TitleBar } from "./TitleBar";
import { t } from "../language";

/** The whole window when the app can't go on: what's wrong, under the window's own buttons. */
export function Stopped({ window, title, children }: { window?: WindowPort; title?: string; children: ReactNode }) {
  return (
    <div className="app" data-system-buttons={!!window?.system || undefined}>
      <div className="column"><TitleBar window={window} brand /><div role="alert"><Empty icon="error" title={title}>{children}</Empty></div></div>
    </div>
  );
}

/** Shows what's in it, or, once drawing that fails, a way to start again instead of a blank window (DUB-145). */
export class Catch extends Component<{ window?: WindowPort; children: ReactNode; reload?: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Stopped window={this.props.window} title={t("stopped.title")}>
        <button type="button" className="btn pri" onClick={this.props.reload ?? (() => location.reload())}>{t("stopped.reload")}</button>
      </Stopped>
    );
  }
}
