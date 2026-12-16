import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { VIDEO_EXTENSIONS, type FindHints, type LinkPart, type LinkPreview, type Part, type PickerPort, type SpeechPort, type VideoPreview } from "../../ports";
import { fitName, length } from "./format";
import { ClipTime } from "./ClipTime";
import { SpeechModel } from "../speech/SpeechModel";
import { LANGUAGES } from "../speech/steps";

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
const isVideo = (path: string) => VIDEO_EXTENSIONS.includes(fileName(path).split(".").pop()?.toLowerCase() ?? "");

/**
 * New project: a name (optional: empty takes the video's name), the video
 * (dropped from the file manager or chosen) and hints for finding its lines.
 * Nothing is made until Create project; the lines recognition model must be here first.
 */
/** From and To as typed: empty is the start or the end. A message when they can't be used. */
export function partOf(from: number | null, to: number | null, lengthMs: number): { fromMs: number | null; toMs: number | null } | string {
  const f = from ?? 0;
  const t = to ?? lengthMs;
  if (f >= lengthMs) return "From is past the end of the video";
  if (t > lengthMs) return "To is past the end of the video";
  if (t < f + 1000) return "To must be at least 1 second after From";
  return { fromMs: f > 0 ? f : null, toMs: t < lengthMs ? t : null };
}

export function NewProjectDialog({ picker, speech, preview, lookLink, readClipboard, createFromLink, create, onClose }: {
  picker: PickerPort; speech?: SpeechPort; preview?: (path: string) => Promise<VideoPreview>;
  lookLink?: (text: string) => Promise<LinkPreview>;
  readClipboard?: () => Promise<string>;
  createFromLink?: (part: LinkPart, name: string, hints: FindHints) => Promise<void>; create: (path: string, name: string | undefined, hints: FindHints, part?: Part) => Promise<void>; onClose: () => void;
}) {
  const [model, setModel] = useState<boolean | null>(speech ? null : true);
  const [characters, setCharacters] = useState("");
  const [language, setLanguage] = useState("");
  // Finding the lines is on unless turned off (Jakub, 16 Dec); off needs no model.
  const [auto, setAuto] = useState(true);
  useEffect(() => { speech?.model().then((m) => setModel(m.ready), () => setModel(false)); }, [speech]);
  const [video, setVideo] = useState<string | null>(null);
  const [look, setLook] = useState<VideoPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [name, setName] = useState("");
  const [source, setSource] = useState<"file" | "link">("file");
  const [linkText, setLinkText] = useState("");
  const [linked, setLinked] = useState<LinkPreview | null>(null);
  const [looking, setLooking] = useState(false);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  // The quality of a link's download: at most this high (as before, 1080p unless picked).
  const [quality, setQuality] = useState<number | null>(null);
  // From and To work the same for a link and a picked file.
  const partLength = source === "link" ? linked?.lengthMs ?? null : video && look ? look.lengthMs : null;
  const part = partLength ? partOf(from, to, partLength) : null;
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

  // Only a video the app can read is taken: a file it can't read keeps the one before.
  const asked = useRef("");
  const take = async (path: string) => {
    if (!isVideo(path)) return setError(`${fileName(path)} isn't a video. Use ${VIDEO_EXTENSIONS.map((e) => e.toUpperCase()).join(", ")}.`);
    setError("");
    if (!preview) { setVideo(path); return; }
    asked.current = path;
    setChecking(true);
    try {
      const p = await preview(path);
      if (asked.current !== path) return;
      setVideo(path);
      setLook(p);
      setFrom(null);
      setTo(null);
    } catch (e) {
      if (asked.current === path) setError(`${fileName(path)}: ${String(e)}. Pick another video.`);
    } finally {
      if (asked.current === path) setChecking(false);
    }
  };
  useEffect(() => picker.onFileDrag?.((d) => {
    if (d.kind === "over") setOver(true);
    else setOver(false);
    if (d.kind === "drop" && d.paths[0]) void take(d.paths[0]);
  }), [picker]);

  const pick = async () => {
    if (pickingNow.current) return;
    pickingNow.current = true;
    setPicking(true);
    try {
      const path = await picker.video();
      if (path) await take(path);
    } catch (e) {
      setError(String(e));
    } finally {
      pickingNow.current = false;
      setPicking(false);
    }
  };
  const lookUp = async (text = linkText) => {
    if (!lookLink || !text.trim() || looking) return;
    setError("");
    setLooking(true);
    try {
      const l = await lookLink(text);
      setLinked(l); setFrom(null); setTo(null);
      const hs = l.heights ?? [];
      setQuality(hs.find((h) => h <= 1080) ?? hs[0] ?? null);
    } catch (err) { setError(String(err)); } finally { setLooking(false); }
  };
  // Ctrl+V anywhere in the dialog (outside a text box) takes a YouTube link, even on the File tab.
  const pasted = (text: string) => {
    if (!lookLink || !/youtu\.?be/i.test(text)) return false;
    setSource("link");
    setLinked(null);
    setLinkText(text.trim());
    void lookUp(text.trim());
    return true;
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select")) return;
      const text = e.clipboardData?.getData("text") ?? "";
      if (pasted(text)) e.preventDefault();
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });
  const pasteButton = async () => {
    setError("");
    let text = "";
    try { text = (await readClipboard?.()) ?? ""; } catch { /* refused: say so below */ }
    if (!text.trim()) return setError("The clipboard is empty. Copy a YouTube link first, or press Ctrl+V.");
    if (!pasted(text)) setError("That isn't a YouTube link. Copy the video's link from YouTube, then try again.");
  };
  const hints = (): FindHints => ({ characters: characters ? Number(characters) : null, language: language || null, ...(auto ? {} : { skip: true }) });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (source === "link") {
      if (!linked || !createFromLink || typeof part !== "object" || part === null) return;
      setBusy(true);
      try { await createFromLink({ url: linked.url, lengthMs: linked.lengthMs, ...part, maxHeight: quality ?? 1080 }, name.trim() || fitName(linked.title), hints()); onClose(); } catch (err) { setError(String(err)); } finally { setBusy(false); }
      return;
    }
    if (!video || typeof part === "string") return;
    setBusy(true);
    const cut = part && (part.fromMs !== null || part.toMs !== null) ? part : undefined;
    try { await create(video, name.trim() || undefined, hints(), cut); onClose(); } catch (err) { setError(String(err)); } finally { setBusy(false); }
  };
  const ready = source === "link" ? !!linked && typeof part === "object" : !!video && !checking && typeof part !== "string";

  return (
    <div className="overlay">
      <form role="dialog" aria-modal="true" aria-labelledby="new-h" className="dialog" style={{ width: "min(460px, calc(100vw - 32px))" }}
        onSubmit={(e) => void submit(e)}>
        <h2 id="new-h" className="dialog-h">New project</h2>
        <div className="dialog-f">
          <label className="ilb" htmlFor="new-n">Name</label>
          <input id="new-n" ref={nameField} className="fld" value={name} maxLength={80}
            placeholder={source === "link" ? (linked ? fitName(linked.title) : "") || "The video's name" : video ? fileName(video).replace(/\.[^.]*$/, "") : "The video's name"}
            onChange={(e) => { setName(e.target.value); setError(""); }} />
        </div>
        <div className="dialog-f" style={{ marginTop: 0 }}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span className="ilb" id="new-v">Video</span>
            {lookLink && (
              <span role="radiogroup" aria-label="Where the video comes from" className="seg" style={{ marginBottom: 6 }}>
                {([["file", "File"], ["link", "YouTube"]] as const).map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={source === id} onClick={() => { setSource(id); setError(""); }}>{label}</button>
                ))}
              </span>
            )}
          </span>
          {source === "link" ? (linked ? (
            <div className="drop picked" aria-labelledby="new-v">
              <span className="picked-pic">
                {linked.pictureUrl ? <img src={linked.pictureUrl} alt="" /> : <Icon name="video" size={20} />}
                <span className="picked-len mono">{length(linked.lengthMs)}</span>
              </span>
              <span className="picked-info">
                <span data-video title={linked.url}>{linked.title}</span>
                <button type="button" className="btn" onClick={() => { setLinked(null); setError(""); }}>Change link</button>
              </span>
            </div>
          ) : (
            <div className="yt-box" aria-labelledby="new-v" aria-busy={looking || undefined}>
              <span className="yt-head">
                <span className="yt-mark"><Icon name="youtube" size={22} /></span>
                <strong>{looking ? "Looking it up…" : "Paste a YouTube link"}</strong>
              </span>
              <span className="yt-row">
                <input className="fld" aria-label="YouTube link" placeholder="youtube.com/watch?v=…" value={linkText} disabled={looking}
                  onChange={(e) => { setLinkText(e.target.value); setError(""); }}
                  onPaste={(e) => { const t = e.clipboardData.getData("text"); if (t) { e.preventDefault(); setLinkText(t); void lookUp(t); } }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void lookUp(); } }} />
                {readClipboard && <button type="button" className="btn pri" disabled={looking} onClick={() => void pasteButton()}>Paste</button>}
              </span>
            </div>
          )) : video && look ? (
            <div className="drop picked" data-over={over || undefined} aria-labelledby="new-v">
              <span className="picked-pic">
                {look.pictureUrl ? <img src={look.pictureUrl} alt="" /> : <Icon name="video" size={20} />}
                <span className="picked-len mono">{length(look.lengthMs)}</span>
              </span>
              <span className="picked-info">
                <span data-video title={video}>{fileName(video)}</span>
                <button type="button" className="btn" disabled={picking || checking} onClick={() => void pick()}>Replace</button>
              </span>
            </div>
          ) : (
            <div className="drop" data-over={over || undefined} aria-labelledby="new-v">
              <Icon name="video" size={20} />
              {video
                ? <span data-video title={video} style={{ minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text)", fontWeight: 500 }}>{fileName(video)}</span>
                : <span>{checking ? "Checking the video…" : "Drop a video here"}</span>}
              <button type="button" className="btn" disabled={picking || checking} onClick={() => void pick()}>{video ? "Replace" : "Select from files"}</button>
            </div>
          )}
        </div>
        {partLength && (
          <div style={{ display: "flex", gap: 12 }}>
            <div className="dialog-f" style={{ flex: 1, marginTop: 0 }}>
              <label className="ilb" htmlFor="new-from">From</label>
              <ClipTime id="new-from" value={from} onChange={setFrom} empty={0}
                min={0} max={Math.max(0, (to ?? partLength) - 1000)} />
            </div>
            <div className="dialog-f" style={{ flex: 1, marginTop: 0 }}>
              <label className="ilb" htmlFor="new-to">To</label>
              <ClipTime id="new-to" value={to} onChange={setTo} empty={partLength}
                min={Math.min(partLength, (from ?? 0) + 1000)} max={partLength} />
            </div>
          </div>
        )}
        {source === "link" && linked && (linked.heights?.length ?? 0) > 0 && (
          <div className="dialog-f" style={{ marginTop: 0 }}>
            <label className="ilb" htmlFor="new-quality">Quality</label>
            <select id="new-quality" className="fld" value={quality ?? ""} onChange={(e) => setQuality(Number(e.target.value))}>
              {linked.heights!.map((h) => <option key={h} value={h}>{`${h}p`}{h > 1080 ? " (big download)" : ""}</option>)}
            </select>
          </div>
        )}
        {typeof part === "string" && (from !== null || to !== null) && <span role="alert" className="err" style={{ margin: "-8px 0 16px" }}>{part}</span>}
        <label className="check" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          Find the characters and lines automatically
        </label>
        {auto && <div style={{ display: "flex", gap: 12 }}>
          <div className="dialog-f" style={{ flex: 1, marginTop: 0 }}>
            <label className="ilb" htmlFor="new-chars">Characters</label>
            <select id="new-chars" className="fld" value={characters} onChange={(e) => setCharacters(e.target.value)}>
              <option value="">Detect automatically</option>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Exactly {n}</option>)}
            </select>
          </div>
          <div className="dialog-f" style={{ flex: 1, marginTop: 0 }}>
            <label className="ilb" htmlFor="new-lang">Spoken language</label>
            <select id="new-lang" className="fld" value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        </div>}
        {auto && speech && model === false && (
          <div className="dialog-f" style={{ marginTop: 0 }}><SpeechModel speech={speech} onReady={() => setModel(true)} /></div>
        )}
        {error && <span role="alert" className="err" style={{ margin: "-8px 0 16px" }}>{error}</span>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn pri" disabled={!ready || busy || (auto && !model)}>Create project</button>
        </div>
      </form>
    </div>
  );
}
