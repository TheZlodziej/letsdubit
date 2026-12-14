import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { VIDEO_EXTENSIONS, type PickerPort } from "../../ports";

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
const isVideo = (path: string) => VIDEO_EXTENSIONS.includes(fileName(path).split(".").pop()?.toLowerCase() ?? "");

/**
 * New project: a name (optional: empty takes the video's name), then the video,
 * dropped from the file manager or chosen. Nothing is made until Create project.
 */
export function NewProjectDialog({ picker, create, onClose }: {
  picker: PickerPort; create: (path: string, name: string | undefined) => Promise<void>; onClose: () => void;
}) {
  const [video, setVideo] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  // The system picker is not modal: only one at a time.
  const [picking, setPicking] = useState(false);
  const pickingNow = useRef(false);
  const nameField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameField.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !pickingNow.current) onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);

  const take = (path: string) => {
    if (!isVideo(path)) return setError(`${fileName(path)} isn't a video. Use ${VIDEO_EXTENSIONS.map((e) => e.toUpperCase()).join(", ")}.`);
    setVideo(path);
    setError("");
  };
  useEffect(() => picker.onFileDrag?.((d) => {
    if (d.kind === "over") setOver(true);
    else setOver(false);
    if (d.kind === "drop" && d.paths[0]) take(d.paths[0]);
  }), [picker]);

  const pick = async () => {
    if (pickingNow.current) return;
    pickingNow.current = true;
    setPicking(true);
    try {
      const path = await picker.video();
      if (path) take(path);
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
    try { await create(video, name.trim() || undefined); onClose(); } catch (err) { setError(String(err)); } finally { setBusy(false); }
  };

  return (
    <div className="overlay">
      <form role="dialog" aria-modal="true" aria-labelledby="new-h" className="dialog" style={{ width: "min(460px, calc(100vw - 32px))" }}
        onSubmit={(e) => void submit(e)}>
        <h2 id="new-h" className="dialog-h">New project</h2>
        <div className="dialog-f">
          <label className="ilb" htmlFor="new-n">Name</label>
          <input id="new-n" ref={nameField} className="fld" value={name} maxLength={80}
            placeholder={video ? fileName(video).replace(/\.[^.]*$/, "") : "The video's name"}
            onChange={(e) => { setName(e.target.value); setError(""); }} />
        </div>
        <div className="dialog-f" style={{ marginTop: 0 }}>
          <span className="ilb" id="new-v">Video</span>
          <div className="drop" data-over={over || undefined} aria-labelledby="new-v">
            <Icon name="video" size={20} />
            {video
              ? <span data-video title={video} style={{ minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text)", fontWeight: 500 }}>{fileName(video)}</span>
              : <span>Drop a video here</span>}
            <button type="button" className="btn" disabled={picking} onClick={() => void pick()}>{video ? "Choose another" : "Choose video"}</button>
          </div>
        </div>
        {error && <span role="alert" className="err" style={{ margin: "-8px 0 16px" }}>{error}</span>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn pri" disabled={!video || busy}>Create project</button>
        </div>
      </form>
    </div>
  );
}
