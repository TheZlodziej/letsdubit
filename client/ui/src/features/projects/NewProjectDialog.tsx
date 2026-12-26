import { useEffect, useRef, useState, type RefObject } from "react";
import { Dialog } from "../../components/Dialog";
import { Field, FieldButton } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { VIDEO_EXTENSIONS, type FindHints, type LinkPart, type LinkPreview, type Part, type PickerPort, type SpeechPort, type VideoPreview } from "../../ports";
import { EMPTY, type Draft } from "./draft";
import { fileName, fitName, isVideo, length } from "./format";
import { ClipTime } from "./ClipTime";
import { linkProblem } from "./link";
import { PartPicture } from "./PartPicture";
import { useNotify } from "../notifications/NotifyContext";
import { UseDefault } from "../../components/UseDefault";
import { SpeechModel } from "../speech/SpeechModel";
import { FindOptions } from "../speech/FindOptions";
import { Select } from "../../components/Select";

/** Short enough to leave room for what's wrong with it. */
const shortName = (path: string) => { const n = fileName(path); return n.length > 40 ? `${n.slice(0, 39)}…` : n; };

/** To shows the last picture kept: the one at To is the first left out, and the video's end has none. */
const BEFORE_MS = 100;

/** An error, in room that's always there: it moves nothing when it comes and goes (Jakub, 25 Dec 23:06). Whole on hover. */
const Wrong = ({ id, children }: { id?: string; children: string }) => <span role="alert" id={id} className="err err-over" title={children}>{children}</span>;

/** A project's video lasts at least this long. */
const SHORTEST_MS = 1000;
const TOO_SHORT = "It's shorter than 1 second";
/** Nor longer than a day (as the core checks a file). */
const LONGEST_MS = 86_400_000;

/**
 * New project: a name (optional: empty takes the video's name), the video
 * (dropped from the file manager or chosen) and hints for finding its lines.
 * Nothing is made until Create project. Until every model is here, the download covers it (DUB-173).
 */
/** From and To as typed: empty is the start or the end. A message when they can't be used. */
export function partOf(from: number | null, to: number | null, lengthMs: number): { fromMs: number | null; toMs: number | null } | string {
  const f = from ?? 0;
  const t = to ?? lengthMs;
  if (f >= lengthMs) return "From is past the end of the video";
  if (t > lengthMs) return "To is past the end of the video";
  if (t < f + SHORTEST_MS) return "To must be at least 1 second after From";
  return { fromMs: f > 0 ? f : null, toMs: t < lengthMs ? t : null };
}

/** 1080p, or the closest there is under it. */
const usualQuality = ({ heights = [] }: LinkPreview) => heights.find((h) => h <= 1080) ?? heights[0] ?? null;

export function NewProjectDialog({ picker, speech, preview, previewAt, lookLink, readClipboard, createFromLink, create, onClose, draft, models, onModels }: {
  /** What it starts with, and what is in it now. */
  draft: RefObject<Draft | null>;
  /** Whether every model is here; null while that isn't known. */
  models: boolean | null; onModels: () => void;
  picker: PickerPort; speech?: SpeechPort; preview?: (path: string) => Promise<VideoPreview>;
  /** A picture of the video at a time (ms). */
  previewAt?: (path: string, ms: number) => Promise<string>;
  lookLink?: (text: string) => Promise<LinkPreview>;
  readClipboard?: () => Promise<string>;
  createFromLink?: (part: LinkPart, name: string, hints: FindHints) => Promise<void>; create: (path: string, name: string | undefined, hints: FindHints, part?: Part) => Promise<void>; onClose: () => void;
}) {
  // "We do not want to allow project creation without the models", also with the lines not found: splitting the voices
  // needs them too (Jakub, 26 Dec 14:22).
  const covered = models === false;
  const [was] = useState(() => draft.current ?? EMPTY);
  // It covers only its page then, so another one can be opened meanwhile. It stays that way, so it doesn't move.
  const waited = useRef(was.waited);
  if (covered) waited.current = true;
  const [find, setFind] = useState(was.find);
  // Finding the lines is on unless turned off (Jakub, 16 Dec).
  const [auto, setAuto] = useState(was.auto);
  const [video, setVideo] = useState(was.video);
  const [look, setLook] = useState(was.look);
  const [checking, setChecking] = useState(false);
  const [name, setName] = useState(was.name);
  const [source, setSource] = useState(was.source);
  const [linkText, setLinkText] = useState(was.linkText);
  const [linked, setLinked] = useState(was.linked);
  const [looking, setLooking] = useState(false);
  const [from, setFrom] = useState(was.from);
  const [to, setTo] = useState(was.to);
  /** The time in the field being used, or the last one: the picture shows it (DUB-149). */
  const [seen, setSeen] = useState<number | null>(null);
  // The quality of a link's download: at most this high (as before, 1080p unless picked).
  const [quality, setQuality] = useState(was.quality);
  // From and To work the same for a link and a picked file.
  const partLength = source === "link" ? linked?.lengthMs ?? null : video && look ? look.lengthMs : null;
  const part = partLength ? partOf(from, to, partLength) : null;
  const [error, setError] = useState(was.error);
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  // The system picker is not modal: only one at a time.
  const [picking, setPicking] = useState(false);
  const pickingNow = useRef(false);
  const nameField = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!covered) nameField.current?.focus(); }, [covered]);
  // Escape does nothing while the system picker is open.
  const close = () => { if (!pickingNow.current) onClose(); };

  const asked = useRef("");
  /** Back to the empty area, to give it another video (Jakub, 25 Dec 23:43). */
  const change = () => { asked.current = ""; setChecking(false); setVideo(null); setLook(null); setLinked(null); setFrom(null); setTo(null); setError(""); };
  // Only a video a project can be made of is taken. Any other file is refused in the empty area (Jakub, 25 Dec 23:12, 23:43).
  const refuse = (why: string) => { change(); setError(why); };
  const take = async (path: string) => {
    if (!isVideo(path)) return refuse(`${shortName(path)} isn't a video. Use ${VIDEO_EXTENSIONS.map((e) => e.toUpperCase()).join(", ")}.`);
    setError("");
    if (!preview) { setVideo(path); return; }
    asked.current = path;
    setChecking(true);
    try {
      const p = await preview(path);
      if (asked.current !== path) return;
      if (p.lengthMs < SHORTEST_MS) throw TOO_SHORT;
      setVideo(path);
      setLook(p);
      setFrom(null);
      setTo(null);
      setSeen(null);
    } catch (e) {
      if (asked.current === path) refuse(`${shortName(path)}: ${String(e)}. Pick another video.`);
    } finally {
      if (asked.current === path) setChecking(false);
    }
  };
  useEffect(() => picker.onFileDrag?.((d) => {
    if (d.kind === "over") setOver(true);
    else setOver(false);
    if (d.kind === "drop" && d.paths[0]) { setSource("file"); void take(d.paths[0]); }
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
      if (l.lengthMs < SHORTEST_MS) throw `${TOO_SHORT}. Paste another link.`;
      if (l.lengthMs > LONGEST_MS) throw "It's longer than 24 hours. Paste another link.";
      setLinked(l); setFrom(null); setTo(null); setSeen(null);
      setQuality(usualQuality(l));
    } catch (err) { setError(String(err)); } finally { setLooking(false); }
  };
  useEffect(() => {
    if (was.pending) void take(was.pending);
    else if (was.looking) void lookUp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    draft.current = { name, source, video, look, pending: checking ? asked.current : null, linkText, linked, looking, from, to, quality, find, auto, error, waited: waited.current };
  });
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
  const hints = (): FindHints => ({ ...find, ...(auto ? {} : { skip: true }) });
  // Neither the video nor a field is to blame (a full disk), so it isn't said at one of them. The dialog stays open.
  const failed = (e: unknown) => notify({ kind: "err", title: "Can't create the project", text: String(e).replace(/^Can't create the project: /, ""), key: "create" });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (source === "link") {
      if (!linked || !createFromLink || typeof part !== "object" || part === null) return;
      setBusy(true);
      try { await createFromLink({ url: linked.url, lengthMs: linked.lengthMs, ...part, maxHeight: quality ?? 1080 }, name.trim() || fitName(linked.title), hints()); onClose(); } catch (err) { failed(err); } finally { setBusy(false); }
      return;
    }
    if (!video || typeof part === "string") return;
    setBusy(true);
    const cut = part && (part.fromMs !== null || part.toMs !== null) ? part : undefined;
    try { await create(video, name.trim() || undefined, hints(), cut); onClose(); } catch (err) { failed(err); } finally { setBusy(false); }
  };
  const ready = source === "link" ? !!linked && typeof part === "object" : !!video && !checking && typeof part !== "string";

  const picked = source === "link" ? linked && { picture: linked.pictureUrl, ms: linked.lengthMs, frames: linked.frames, hint: linked.url } : video && look && { picture: look.pictureUrl, ms: look.lengthMs, frames: null, hint: video };
  // Only a link that can't become one is said while it's typed: nothing is looked up before Enter (Jakub, 25 Dec 21:55).
  const linkError = error || (looking ? "" : linkProblem(linkText));
  const badFrom = from !== null && from >= (partLength ?? 0);
  const partError = typeof part === "string" ? part : "";
  const changeButton = <button type="button" className="btn sm" onClick={change}><Icon name="back" />Change video</button>;

  return (
    <Dialog kind={{ icon: "plus" }} title="New project" size="large" pane={waited.current} onClose={close} onSubmit={(e) => void submit(e)}
      cover={covered && speech && (
        <Dialog kind={{ icon: "download" }} role="alertdialog" title="Download the models" pane onClose={close}
          extra={<SpeechModel speech={speech} what="A new project" onReady={onModels} />} />
      )}
      extra={<>
        <div className="new">
          <div>
            <label className="ilb" htmlFor="new-n">Name</label>
            <Field id="new-n" inputRef={nameField} value={name} maxLength={80}
              placeholder={source === "link" ? (linked ? fitName(linked.title) : "") || "The video's name" : video ? fileName(video).replace(/\.[^.]*$/, "") : "The video's name"}
              onChange={(e) => { setName(e.target.value); setError(""); }} onClear={() => setName("")}
              actions={<UseDefault disabled={!name} onClick={() => setName("")} />} />
          </div>
          {/* The empty area and a picked video are as high as each other, so nothing around them moves (Jakub, 25 Dec 23:43). */}
          {picked ? (
            <div className="picked" data-over={over || undefined} role="group" aria-labelledby="new-v">
              <div>
                <span className="ilb" id="new-v">Video</span>
                <span className="picked-pic" title={picked.hint}>
                  {picked.picture ? <PartPicture key={picked.hint} usual={picked.picture} ms={seen} frames={picked.frames} pictureAt={source === "file" && previewAt && video ? (ms) => previewAt(video, ms) : undefined} /> : <Icon name="video" size={36} />}
                  {changeButton}
                  <span className="picked-len mono">{length(picked.ms)}</span>
                </span>
              </div>
              <div className="picked-fields">
                {partLength && (
                  <div className="new-part err-under">
                    <div className="grow">
                      <label className="ilb" htmlFor="new-from">From</label>
                      <ClipTime id="new-from" value={from} onChange={setFrom} empty={0} onLook={setSeen}
                        max={partLength - SHORTEST_MS} bad={badFrom ? partError : ""} />
                    </div>
                    <div className="grow">
                      <label className="ilb" htmlFor="new-to">To</label>
                      <ClipTime id="new-to" value={to} onChange={setTo} empty={partLength} onLook={(ms) => setSeen(Math.max(0, ms - BEFORE_MS))}
                        max={partLength} bad={badFrom ? "" : partError} />
                    </div>
                    {partError && <Wrong id={badFrom ? "new-from-e" : "new-to-e"}>{partError}</Wrong>}
                  </div>
                )}
                {source === "link" && linked && (linked.heights?.length ?? 0) > 0 && (
                  <div>
                    <label className="ilb" htmlFor="new-quality">Quality</label>
                    <Select id="new-quality" value={String(quality ?? "")} onChange={(v) => setQuality(Number(v))}
                      options={linked.heights!.map((h) => ({ value: String(h), label: `${h}p${h > 1080 ? " (big download)" : ""}` }))}
                      actions={<UseDefault disabled={quality === usualQuality(linked)} onClick={() => setQuality(usualQuality(linked))} />} />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="new-empty">
              <span className="ilb" id="new-v">Video</span>
              {lookLink && (
                <span role="radiogroup" aria-label="Where the video comes from" className="seg">
                  {([["file", "File"], ["link", "YouTube"]] as const).map(([id, label]) => (
                    <button key={id} type="button" role="radio" aria-checked={source === id} onClick={() => { setSource(id); setError(""); }}>{label}</button>
                  ))}
                </span>
              )}
              {source === "link" ? (
                <div className="drop yt-box" role="group" aria-labelledby="new-v" aria-busy={looking || undefined}>
                  <Icon name="youtube" size={32} />
                  <span className="b">{looking ? "Looking it up…" : "Paste a YouTube link"}</span>
                  <div className="err-under">
                    <Field lead="link" aria-label="YouTube link" placeholder="youtube.com/watch?v=…" value={linkText} disabled={looking} aria-invalid={!!linkError || undefined} aria-describedby={linkError ? "new-link-e" : undefined}
                      onChange={(e) => { setLinkText(e.target.value); setError(""); }} onClear={() => setLinkText("")}
                      onPaste={(e) => { const t = e.clipboardData.getData("text"); if (t) { e.preventDefault(); setLinkText(t); void lookUp(t); } }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void lookUp(); } }}
                      actions={readClipboard && <FieldButton icon="paste" label="Paste" text="Paste" disabled={looking} onClick={() => void pasteButton()} />} />
                    {linkError && <Wrong id="new-link-e">{linkError}</Wrong>}
                  </div>
                </div>
              ) : (
                <div className="drop" data-over={over || undefined} role="group" aria-labelledby="new-v">
                  <Icon name="video" size={32} />
                  {video
                    ? <span data-video className="b cut" title={video} style={{ maxWidth: "100%" }}>{fileName(video)}</span>
                    : <span className="b">{checking ? "Checking the video…" : "Drop a video here"}</span>}
                  <div className="err-under">
                    {video ? changeButton : <button type="button" className="btn" aria-describedby={error ? "new-file-e" : undefined} disabled={picking || checking} onClick={() => void pick()}><Icon name="folder" />Select from files</button>}
                    {error && <Wrong id="new-file-e">{error}</Wrong>}
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="new-lines">
            <div className="row new-split">
              <label className="check">
                <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
                Find the characters and lines automatically
              </label>
            </div>
            <FindOptions off={!auto} speech={speech} value={find} onChange={setFind} />
          </div>
        </div>
      </>}
      actions={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn pri" disabled={!ready || busy || !models}>Create project</button>
      </>} />
  );
}
