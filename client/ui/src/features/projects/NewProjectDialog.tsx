import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import type { PickerPort } from "../../ports";

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
const stem = (path: string) => fileName(path).replace(/\.[^.]*$/, "");

/**
 * New project: says what a project is, then lets you choose the video and
 * name it. Nothing is made until Create project.
 */
export function NewProjectDialog({ picker, create, onClose }: {
  picker: PickerPort; create: (path: string, name: string) => Promise<void>; onClose: () => void;
}) {
  const [video, setVideo] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The system picker is not modal: only one at a time.
  const [picking, setPicking] = useState(false);
  const pickingNow = useRef(false);
  const choose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    choose.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !pickingNow.current) onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);

  const pick = async () => {
    if (pickingNow.current) return;
    pickingNow.current = true;
    setPicking(true);
    try {
      const path = await picker.video();
      if (path) {
        // A name you typed stays; otherwise follow the file.
        setName((n) => (n.trim() && (!video || n !== stem(video)) ? n : stem(path)));
        setVideo(path);
        setError("");
      }
    } catch (e) {
      setError(String(e));
    } finally {
      pickingNow.current = false;
      setPicking(false);
    }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!video) return;
    setBusy(true);
    try { await create(video, name); onClose(); } catch (err) { setError(String(err)); } finally { setBusy(false); }
  };

  return (
    <div className="overlay">
      <form role="dialog" aria-modal="true" aria-labelledby="new-h" aria-describedby="new-p" className="dialog" style={{ width: "min(460px, calc(100vw - 32px))" }}
        onSubmit={(e) => void submit(e)}>
        <h2 id="new-h" className="dialog-h">New project</h2>
        <p id="new-p" className="dialog-p" style={{ marginBottom: 0 }}>
          A project is one video your party dubs together. Choose the video, and DubParty makes a copy of it that every screen can play.
        </p>
        <div className="dialog-f">
          <span className="ilb" id="new-v">Video</span>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button ref={choose} type="button" className="btn" aria-describedby="new-v" disabled={picking} onClick={() => void pick()}>
              <Icon name="video" />{video ? "Choose another" : "Choose video"}
            </button>
            <span data-video style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: video ? "var(--text)" : "var(--muted)" }}
              title={video ?? undefined}>
              {video ? fileName(video) : "MP4, MOV, MKV, WebM or AVI"}
            </span>
          </div>
        </div>
        <div className="dialog-f" style={{ marginTop: 0 }}>
          <label className="ilb" htmlFor="new-n">Name</label>
          <input id="new-n" className="fld" value={name} maxLength={80} placeholder="Named after the video"
            onChange={(e) => { setName(e.target.value); setError(""); }} />
        </div>
        {error && <span role="alert" className="err" style={{ margin: "-8px 0 16px" }}>{error}</span>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn pri" disabled={!video || !name.trim() || busy}>Create project</button>
        </div>
      </form>
    </div>
  );
}
