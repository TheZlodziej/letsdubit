import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import type { Line, Project, ProjectsPort, Script } from "../../ports";
import { Timeline } from "../editor/Timeline";
import {
  addCharacter, addLine, clock, moveLine, nextColour, parseClock, removeCharacter, removeLine, renameCharacter, sameScript, setIn, setOut, updateLine,
} from "../editor/script";
import { length } from "./format";

const EMPTY: Script = { characters: [], lines: [] };
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * The line editor (canvas: Line editor): characters, lines, the video, the
 * selected line and the timeline. Edits are a draft until Save.
 */
export function EditorScreen({ project, projects, onRenamed, onDirty, onBack }: {
  project: Project; projects: ProjectsPort; onRenamed: (p: Project) => void; onDirty: (dirty: boolean) => void; onBack: () => void;
}) {
  const lengthMs = project.lengthMs ?? 0;
  const [video, setVideo] = useState<string | null>(null);
  const [videoError, setVideoError] = useState("");
  const [savedName, setSavedName] = useState(project.name);
  const [name, setName] = useState(project.name);
  const [saved, setSaved] = useState<Script | null>(null);
  const [script, setScript] = useState<Script>(EMPTY);
  const [selLine, setSelLine] = useState<string | null>(null);
  const [selChar, setSelChar] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const stopAt = useRef<number | null>(null);

  const dirty = name !== savedName || (saved !== null && !sameScript(script, saved));

  useEffect(() => {
    let live = true;
    projects.videoUrl(project.id).then((u) => live && setVideo(u), (e) => live && setVideoError(String(e)));
    projects.script(project.id).then((s) => { if (live) { setSaved(s); setScript(s); } }, (e) => live && setError(String(e)));
    return () => { live = false; };
  }, [projects, project.id]);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  // The playhead follows the video smoothly while it plays.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const v = player.current;
      if (v) {
        const ms = v.currentTime * 1000;
        if (stopAt.current !== null && ms >= stopAt.current) { v.pause(); stopAt.current = null; }
        setTime(ms);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const seek = useCallback((ms: number) => {
    const t = Math.max(0, Math.min(lengthMs, ms));
    setTime(t);
    stopAt.current = null;
    if (player.current) player.current.currentTime = t / 1000;
  }, [lengthMs]);
  const togglePlay = useCallback(() => {
    const v = player.current;
    if (!v) return;
    if (v.paused) void v.play()?.catch?.(() => undefined); else v.pause();
  }, []);

  const lines = script.lines;
  const line = lines.find((l) => l.id === selLine) ?? null;
  const at = line ? lines.indexOf(line) : -1;
  const who = (id: string | null) => script.characters.find((c) => c.id === id) ?? null;
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lines.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => !q || l.text.toLowerCase().includes(q) || (who(l.character)?.name.toLowerCase().includes(q) ?? false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, search, script.characters]);

  const edit = (s: Script) => { setScript(s); setStatus(""); setError(""); };
  const pick = (l: Line) => { setSelLine(l.id); if (l.character) setSelChar(l.character); seek(l.startMs); };
  const step = (d: number) => { const l = lines[at + d]; if (l) pick(l); };
  const playLine = () => {
    const v = player.current;
    if (!line || !v) return;
    seek(line.startMs);
    stopAt.current = line.endMs;
    void v.play()?.catch?.(() => undefined);
  };

  const onAddCharacter = () => {
    const [s, c] = addCharacter(script);
    edit(s);
    setSelChar(c.id);
    setRenaming(c.id);
  };
  const onRemoveCharacter = (id: string) => {
    if (script.lines.some((l) => l.character === id)) setAsking(id);
    else { edit(removeCharacter(script, id)); setSelChar(null); }
  };
  const onAddLine = () => {
    const made = addLine(script, time, lengthMs, selChar ?? line?.character ?? null);
    if (!made) return;
    edit(made[0]);
    setSelLine(made[1].id);
  };

  // Space plays, I and O set In and Out of the selected line.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("[role=dialog]")) return;
      if (e.key === " ") { e.preventDefault(); togglePlay(); }
      else if (line && (e.key === "i" || e.key === "I")) setScript((s) => setIn(s, line.id, time));
      else if (line && (e.key === "o" || e.key === "O")) setScript((s) => setOut(s, line.id, time, lengthMs));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [line, time, lengthMs, togglePlay]);

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      if (name !== savedName) {
        const p = await projects.rename(project.id, name);
        setName(p.name);
        setSavedName(p.name);
        onRenamed(p);
      }
      if (saved && !sameScript(script, saved)) {
        const s = await projects.saveScript(project.id, script);
        setSaved(s);
        setScript(s);
      }
      setStatus("Saved");
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };
  const discard = () => { setName(savedName); if (saved) setScript(saved); setError(""); setRenaming(null); };

  const asked = who(asking);
  const ch = who(selChar);

  return (
    <main className="main editor">
      <div className="editor-body">
        <section aria-label="Characters and lines" className="editor-lines">
          <div className="phd"><span>Characters</span><span className="lbl" style={{ fontWeight: 400 }}>{script.characters.length}</span></div>
          <div className="ed-tools">
            <span style={{ flex: 1 }} />
            <button type="button" className="tb" disabled={!ch} onClick={() => ch && setRenaming(ch.id)}><Icon name="edit" />Rename</button>
            <button type="button" className="tb" onClick={onAddCharacter} aria-label="Add character"><Icon name="plus" />Add</button>
            <button type="button" className="tb" disabled={!ch} onClick={() => ch && onRemoveCharacter(ch.id)} aria-label="Remove character"><Icon name="trash" />Remove</button>
          </div>
          <div className="th" style={{ gridTemplateColumns: "36px 64px minmax(0, 1fr)" }}><span>#</span><span>Colour</span><span>Name</span></div>
          <div role="listbox" aria-label="Characters" className="ed-chars">
            {script.characters.map((c, i) => (
              <div key={c.id} role="option" aria-selected={c.id === selChar} className="ed-row" style={{ gridTemplateColumns: "36px 64px minmax(0, 1fr)" }}
                onClick={() => setSelChar(c.id)} onDoubleClick={() => setRenaming(c.id)}>
                <span className="mono" style={{ color: "var(--muted)" }}>{i + 1}</span>
                <button type="button" className="tp" aria-label={`Change colour of ${c.name}`} title="Change colour"
                  style={{ width: 28, height: 24, justifyContent: "flex-start", padding: 0 }} onClick={(e) => { e.stopPropagation(); edit(nextColour(script, c.id)); }}>
                  <span data-swatch style={{ width: 16, height: 16, borderRadius: 3, background: c.colour }} />
                </button>
                {renaming === c.id
                  ? <CharacterName character={c} onDone={(n) => { if (n !== null && n.trim()) edit(renameCharacter(script, c.id, n.trim())); setRenaming(null); }} />
                  : <span style={{ color: c.colour, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>}
              </div>
            ))}
            {script.characters.length === 0 && <div className="editor-empty">No characters yet. Press Add to make one.</div>}
          </div>
          <div className="phd" style={{ borderTop: "1px solid var(--line)" }}><span>Lines</span><span className="lbl" style={{ fontWeight: 400 }}>{lines.length}</span></div>
          <div className="ed-tools">
            <div style={{ position: "relative", flex: 1, maxWidth: 260 }}>
              <span style={{ position: "absolute", left: 8, top: 7, color: "var(--muted)" }}><Icon name="search" /></span>
              <input className="fld" type="search" aria-label="Search lines" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 30 }} />
            </div>
            <span style={{ flex: 1 }} />
            <button type="button" className="tb" onClick={onAddLine} disabled={lengthMs < 200} aria-label="Add line"><Icon name="plus" />Add</button>
            <button type="button" className="tb" disabled={!line} aria-label="Remove line"
              onClick={() => { if (line) { const next = lines[at + 1] ?? lines[at - 1]; edit(removeLine(script, line.id)); setSelLine(next?.id ?? null); } }}><Icon name="trash" />Remove</button>
          </div>
          <div className="th" style={{ gridTemplateColumns: "36px 96px 104px minmax(0, 1fr)" }}><span>#</span><span>In</span><span>Character</span><span>Text</span></div>
          <div role="listbox" aria-label="Lines" className="ed-lines">
            {shown.map(({ l, n }) => {
              const c = who(l.character);
              return (
                <button key={l.id} type="button" role="option" aria-selected={l.id === selLine} className="ed-row" style={{ gridTemplateColumns: "36px 96px 104px minmax(0, 1fr)" }} onClick={() => pick(l)}>
                  <span className="mono" style={{ color: "var(--muted)" }}>{n}</span>
                  <span className="mono" style={{ color: "var(--text-2)" }}>{clock(l.startMs)}</span>
                  <span className="ed-cut" style={{ color: c?.colour ?? "var(--muted)", fontWeight: 500 }}>{c?.name ?? "Nobody"}</span>
                  <span className="ed-cut" style={{ color: l.text ? undefined : "var(--muted)" }}>{l.text || "No text"}</span>
                </button>
              );
            })}
            {lines.length === 0 && (
              <div className="empty" style={{ flex: 1 }}>
                <strong>No lines yet</strong>
                <span>Move the playhead to where someone speaks and press Add.</span>
              </div>
            )}
          </div>
        </section>
        <div className="editor-side">
          <div className="stage">
            {video
              ? <video ref={player} src={video} preload="metadata" aria-label={`${project.name} video`} onClick={togglePlay}
                onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime * 1000)} />
              : <span style={{ color: "#C9CED6", padding: 24 }}>{videoError || "Loading the video…"}</span>}
            {line?.text && <span className="stage-sub">{line.text}</span>}
          </div>
          <div className="stage-bar">
            <button type="button" className="tp" aria-label="Previous line" title="Previous line" disabled={at <= 0} onClick={() => step(-1)}><Icon name="prev" /></button>
            <button type="button" className="tp" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause (Space)" : "Play (Space)"} onClick={togglePlay} style={{ color: "#FFFFFF" }}><Icon name={playing ? "pause" : "play"} /></button>
            <button type="button" className="tp" aria-label="Next line" title="Next line" disabled={at < 0 ? lines.length === 0 : at >= lines.length - 1} onClick={() => step(at < 0 ? 1 : 1)}><Icon name="next" /></button>
            <span className="mono" data-time style={{ marginLeft: 8, color: "#FFFFFF" }}>{clock(time)}</span>
            <span className="mono" style={{ color: "#7D8592" }}>&nbsp;/ {length(project.lengthMs)}</span>
          </div>
          <div className="ed-side-body">
            {line ? (
              <LineForm key={line.id} line={line} n={at + 1} count={lines.length} script={script} time={time} lengthMs={lengthMs}
                onChange={edit} onStep={step} onPlay={playLine} />
            ) : (
              <p className="lbl" style={{ margin: 0 }}>Pick a line in the list or on the timeline, or press Add under Lines.</p>
            )}
            <div style={{ maxWidth: 360, marginTop: "auto", paddingTop: 8, borderTop: "1px solid var(--line-soft)" }}>
              <label className="ilb" htmlFor="ed-name">Project name</label>
              <input id="ed-name" className="fld" value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setError(""); setStatus(""); }} />
            </div>
          </div>
        </div>
      </div>
      <Timeline script={script} lengthMs={lengthMs} timeMs={time} selected={selLine} onSeek={seek} onSelect={pick}
        onMove={(id, ms) => setScript((s) => moveLine(s, id, ms, lengthMs))}
        onIn={(id, ms) => setScript((s) => setIn(s, id, ms))}
        onOut={(id, ms) => setScript((s) => setOut(s, id, ms, lengthMs))} />
      <footer className="footer">
        <button type="button" className="tb" onClick={onBack}><Icon name="back" />Projects</button>
        <div className="footer-status">
          {error
            ? <span role="alert" className="err" style={{ margin: 0 }}>{error}</span>
            : <span role="status" style={{ color: dirty ? "var(--warn)" : undefined }}>{dirty ? "Not saved" : status}</span>}
        </div>
        <button type="button" className="btn" disabled={!dirty || saving} onClick={discard}>Discard</button>
        <button type="button" className="btn pri" disabled={!dirty || saving || !name.trim()} onClick={() => void save()}>Save</button>
      </footer>
      {asked && (
        <ConfirmDialog title={`Remove ${asked.name}?`} yes="Remove character" no="Cancel"
          onYes={() => { edit(removeCharacter(script, asked.id)); setSelChar(null); setAsking(null); }} onNo={() => setAsking(null)}>
          {asked.name} says {script.lines.filter((l) => l.character === asked.id).length} lines. They stay, said by nobody, until you pick someone else.
        </ConfirmDialog>
      )}
    </main>
  );
}

function CharacterName({ character, onDone }: { character: { name: string }; onDone: (name: string | null) => void }) {
  const [v, setV] = useState(character.name);
  return (
    <span style={{ display: "flex", gap: 4, alignItems: "center" }} onClick={(e) => e.stopPropagation()}>
      <input className="fld" aria-label="Character name" autoFocus value={v} maxLength={40} style={{ height: 24, borderColor: "var(--primary)", maxWidth: 220 }}
        onFocus={(e) => e.currentTarget.select()} onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") onDone(v); else if (e.key === "Escape") { e.stopPropagation(); onDone(null); } }} />
      <button type="button" className="tb" style={{ height: 24 }} onClick={() => onDone(v)}>Save</button>
    </span>
  );
}

/** The selected line: character, text, In, Out. Times are typed (Enter or leaving the field), nudged with ↑ ↓ by 0.1 s, or set to the playhead. */
function LineForm({ line, n, count, script, time, lengthMs, onChange, onStep, onPlay }: {
  line: Line; n: number; count: number; script: Script; time: number; lengthMs: number;
  onChange: (s: Script) => void; onStep: (d: number) => void; onPlay: () => void;
}) {
  return (
    <section aria-label="Selected line" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Line {n}</h2><span className="lbl">of {count}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="tb" onClick={onPlay}><Icon name="play" />Play line</button>
        <button type="button" className="tb" aria-label="Previous line" disabled={n <= 1} onClick={() => onStep(-1)}><Icon name="up" size={14} /></button>
        <button type="button" className="tb" aria-label="Next line" disabled={n >= count} onClick={() => onStep(1)}><Icon name="down" size={14} /></button>
      </div>
      <div style={{ maxWidth: 280 }}>
        <label className="ilb" htmlFor="ln-who">Character</label>
        <select id="ln-who" className="fld" value={line.character ?? ""} onChange={(e) => onChange(updateLine(script, line.id, { character: e.target.value || null }))}>
          <option value="">Nobody</option>
          {script.characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div>
        <label className="ilb" htmlFor="ln-text">Text</label>
        <textarea id="ln-text" className="fld" rows={2} maxLength={500} value={line.text} placeholder="What they say"
          style={{ height: "auto", padding: "8px 10px", fontSize: 15, lineHeight: 1.4, resize: "vertical" }}
          onChange={(e) => onChange(updateLine(script, line.id, { text: e.target.value }))} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) 90px", gap: 14, maxWidth: 640 }}>
        <TimeField id="ln-in" label="In" ms={line.startMs} onSet={(ms) => onChange(setIn(script, line.id, ms))} playhead={time} />
        <TimeField id="ln-out" label="Out" ms={line.endMs} onSet={(ms) => onChange(setOut(script, line.id, ms, lengthMs))} playhead={time} />
        <div><span className="ilb">Duration</span><span className="mono" data-duration style={{ display: "flex", alignItems: "center", height: 30, color: "var(--text-2)" }}>{((line.endMs - line.startMs) / 1000).toFixed(1)} s</span></div>
      </div>
    </section>
  );
}

function TimeField({ id, label, ms, playhead, onSet }: { id: string; label: string; ms: number; playhead: number; onSet: (ms: number) => void }) {
  const [text, setText] = useState(clock(ms));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(clock(ms)); setBad(false); }, [ms]);
  const commit = () => {
    const v = parseClock(text);
    if (v === null) { setBad(true); return; }
    onSet(v);
    setText(clock(ms));
  };
  return (
    <div>
      <label className="ilb" htmlFor={id}>{label}</label>
      <div style={{ display: "flex", gap: 4 }}>
        <input id={id} className="fld mono" value={text} aria-invalid={bad || undefined} aria-describedby={bad ? `${id}-e` : undefined}
          onChange={(e) => { setText(e.target.value); setBad(false); }} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); onSet(ms + (e.key === "ArrowUp" ? 100 : -100)); }
          }} />
        <button type="button" className="btn" style={{ width: 30, padding: 0, justifyContent: "center", flexShrink: 0 }}
          aria-label={`Set ${label} to playhead`} title={`Set ${label} to playhead (${label[0]})`} onClick={() => onSet(playhead)}><Icon name="pin" /></button>
      </div>
      {bad && <span id={`${id}-e`} className="err">Type a time like 1:23.4</span>}
    </div>
  );
}
