import { useEffect, useRef, useState } from "react";
import { Dialog } from "../../components/Dialog";
import type { FindHints, SpeechPort } from "../../ports";
import { FindOptions } from "../speech/FindOptions";
import { ModelsDownload } from "../speech/ModelsDownload";

/** How a project's lines are found again. A form like New project, not a question or a warning (Jakub, 25 Dec 18:48). */
export function RegenerateDialog({ name, all, find: start, speech, models, onModels, onRegenerate, onClose }: {
  name: string; /** Its voices too. */ all: boolean; /** What it was found with. */ find: FindHints; speech?: SpeechPort;
  /** Whether every model is here; null while that isn't known. */
  models: boolean | null; onModels: () => void; onRegenerate: (find: FindHints) => void; onClose: () => void;
}) {
  const [find, setFind] = useState(start);
  const options = useRef<HTMLDivElement>(null);
  const covered = models === false;
  useEffect(() => { if (!covered) options.current?.querySelector("input")?.focus(); }, [covered]);
  return (
    <Dialog kind={{ icon: "regenerate" }} title={["Regenerate the lines of ", name, ""]} size="large" onClose={onClose}
      cover={covered && speech && <ModelsDownload speech={speech} what="Regenerating" onReady={onModels} />}
      extra={<div ref={options} className="dialog-f"><FindOptions speech={speech} value={find} onChange={setFind} /></div>}
      actions={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn pri" onClick={() => onRegenerate(find)}>{all ? "Regenerate all" : "Regenerate lines"}</button>
      </>} />
  );
}
