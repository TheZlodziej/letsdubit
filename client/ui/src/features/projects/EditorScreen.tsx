import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import type { Character, Line, Project, ProjectsPort, Script, SpeechPort } from "../../ports";
import { FindLinesDialog } from "../speech/FindLinesDialog";
import { Splitter } from "../editor/Splitter";
import { Timeline } from "../editor/Timeline";
import {
  addCharacter, addLine, clock, mergeCharacters, mergeWithNext, parseClock, removeCharacter, removeLine, renameCharacter, sameScript, setColour, setIn, setOut,
  splitLine, updateLine,
} from "../editor/script";
import { length } from "./format";

const EMPTY: Script = { characters: [], lines: [] };
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** Sizes of the editor's areas, kept between visits. */
const SIZES = "dubparty.editor.sizes";
const VOLUME = "dubparty.editor.volume";
type Sizes = { w: number; ch: number; tl: number };
const LIMITS = { w: [320, 900], ch: [96, 600], tl: [140, 560] } as const;
function loadSizes(): Sizes {
  const d = { w: 520, ch: 200, tl: 240 };
  try { return { ...d, ...JSON.parse(localStorage.getItem(SIZES) ?? "{}") }; } catch { return d; }
}

/**
 * The line editor (canvas: Line editor): characters, lines, the video, the
 * selected line and the timeline. Edits are a draft until Save.
 */
export function EditorScreen({ project, projects, speech, onDirty, onBack }: {
  project: Project; projects: ProjectsPort; speech?: SpeechPort; onDirty: (dirty: boolean) => void; onBack: () => void;
}) {
  const [finding, setFinding] = useState(false);
  const lengthMs = project.lengthMs ?? 0;
  const [video, setVideo] = useState<string | null>(null);
  const [videoError, setVideoError] = useState("");
  const [wave, setWave] = useState<Uint8Array | null>(null);
  const [saved, setSaved] = useState<Script | null>(null);
  const [script, setScript] = useState<Script>(EMPTY);
  const [selLine, setSelLine] = useState<string | null>(null);
  const [selChar, setSelChar] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [volume, setVolumeNow] = useState(() => { const v = Number(localStorage.getItem(VOLUME) ?? 1); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; });
  const [muted, setMuted] = useState(false);
  const setVolume = (v: number) => { setVolumeNow(v); setMuted(false); localStorage.setItem(VOLUME, String(v)); };
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [sizes, setSizes] = useState<Sizes>(loadSizes);
  const player = useRef<HTMLVideoElement>(null);
  /** Play line / loop: where to stop (or jump back from). */
  const span = useRef<{ from: number; to: number } | null>(null);

  const dirty = saved !== null && !sameScript(script, saved);
  const size = (k: keyof Sizes) => (v: number) => setSizes((s) => { const n = { ...s, [k]: v }; localStorage.setItem(SIZES, JSON.stringify(n)); return n; });

  useEffect(() => {
    let live = true;
    projects.videoUrl(project.id).then((u) => live && setVideo(u), (e) => live && setVideoError(String(e)));
    projects.script(project.id).then((s) => { if (live) { setSaved(s); setScript(s); } }, (e) => live && setError(String(e)));
    projects.waveform(project.id).then((w) => live && setWave(w), () => undefined);
    return () => { live = false; };
  }, [projects, project.id]);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  useEffect(() => { if (player.current) { player.current.volume = volume; player.current.muted = muted; } }, [volume, muted, video]);

  const lines = script.lines;
  const line = lines.find((l) => l.id === selLine) ?? null;
  const at = line ? lines.indexOf(line) : -1;

  // The playhead follows the video smoothly while it plays; a line plays to its Out, or loops.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const v = player.current;
      if (v) {
        const ms = v.currentTime * 1000;
        const sp = span.current;
        if (sp && ms >= sp.to) {
          if (loop) v.currentTime = sp.from / 1000;
          else { v.pause(); span.current = null; }
        }
        setTime(v.currentTime * 1000);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, loop]);

  const seek = useCallback((ms: number) => {
    const t = Math.max(0, Math.min(lengthMs, ms));
    setTime(t);
    span.current = null;
    if (player.current) player.current.currentTime = t / 1000;
  }, [lengthMs]);
  const togglePlay = useCallback(() => {
    const v = player.current;
    if (!v) return;
    if (v.paused) {
      // Looping a line: play keeps going round it.
      if (loop && line) span.current = { from: line.startMs, to: line.endMs };
      void v.play()?.catch?.(() => undefined);
    } else v.pause();
  }, [loop, line]);
  const playLine = (l: Line | null = line) => {
    const v = player.current;
    if (!l || !v) return;
    seek(l.startMs);
    span.current = { from: l.startMs, to: l.endMs };
    void v.play()?.catch?.(() => undefined);
  };

  const who = (id: string | null) => script.characters.find((c) => c.id === id) ?? null;
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const name = (id: string | null) => script.characters.find((c) => c.id === id)?.name.toLowerCase() ?? "";
    return lines.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => !q || l.text.toLowerCase().includes(q) || name(l.character).includes(q));
  }, [lines, search, script.characters]);

  const edit = (s: Script) => { setScript(s); setStatus(""); setError(""); };
  const change = (f: (s: Script) => Script) => { setScript(f); setStatus(""); setError(""); };
  const pick = (l: Line) => { setSelLine(l.id); if (l.character) setSelChar(l.character); seek(l.startMs); };
  const step = (d: number) => { const l = lines[at + d]; if (l) pick(l); };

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
  const addAt = (character: string | null, ms: number) => {
    const made = addLine(script, ms, lengthMs, character);
    if (!made) return;
    edit(made[0]);
    setSelLine(made[1].id);
    seek(made[1].startMs);
  };
  const split = (l: Line | null = line) => {
    const made = l && splitLine(script, l.id, time);
    if (made) { edit(made[0]); setSelLine(made[1].id); }
  };
  const mergeNext = (l: Line | null = line) => {
    const s = l && mergeWithNext(script, l.id);
    if (s && l) { edit(s); setSelLine(l.id); }
  };
  const remove = (l: Line | null = line) => {
    if (!l) return;
    const i = lines.indexOf(l);
    const next = lines[i + 1] ?? lines[i - 1];
    edit(removeLine(script, l.id));
    setSelLine(next?.id ?? null);
  };
  const pickColour = (c: Character) => {
    const input = document.getElementById(`colour-${c.id}`) as HTMLInputElement | null;
    if (!input) return;
    try { input.showPicker(); } catch { input.click(); }
  };
  const canSplit = !!line && time - line.startMs >= 200 && line.endMs - time >= 200;

  // Space plays, I and O set In and Out of the selected line.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")) return;
      if (e.key === " ") { e.preventDefault(); togglePlay(); }
      else if (line && (e.key === "i" || e.key === "I")) change((s) => setIn(s, line.id, time));
      else if (line && (e.key === "o" || e.key === "O")) change((s) => setOut(s, line.id, time, lengthMs));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [line, time, lengthMs, togglePlay]);

  const save = async () => {
    if (!saved) return;
    setSaving(true);
    setError("");
    try {
      const s = await projects.saveScript(project.id, script);
      setSaved(s);
      setScript(s);
      setStatus("Saved");
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };
  const discard = () => { if (saved) setScript(saved); setError(""); setRenaming(null); };

  const asked = who(asking);
  const ch = who(selChar);

  return (
    <main className="main editor">
      <div className="editor-body" style={{ gridTemplateColumns: `${sizes.w}px 3px minmax(0, 1fr)` }}>
        <section aria-label="Characters and lines" className="editor-lines">
          <div style={{ height: sizes.ch, flexShrink: 0, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div className="phd"><span>Characters</span><span className="lbl" style={{ fontWeight: 400 }}>{script.characters.length}</span></div>
            <div className="ed-tools">
              <span style={{ flex: 1 }} />
              <button type="button" className="tb" onClick={onAddCharacter} aria-label="Add character"><Icon name="plus" />Add</button>
              <button type="button" className="tb" disabled={!ch} onClick={() => ch && onRemoveCharacter(ch.id)} aria-label="Remove character"><Icon name="trash" />Remove</button>
            </div>
            <div className="th" style={{ gridTemplateColumns: "36px 64px minmax(0, 1fr)" }}><span>#</span><span>Colour</span><span>Name</span></div>
            <div role="listbox" aria-label="Characters" className="ed-chars">
              {script.characters.map((c, i) => (
                <div key={c.id} role="option" aria-selected={c.id === selChar} className="ed-row" style={{ gridTemplateColumns: "36px 64px minmax(0, 1fr)" }}
                  onClick={() => setSelChar(c.id)}>
                  <span className="mono" style={{ color: "var(--muted)" }}>{i + 1}</span>
                  <input type="color" id={`colour-${c.id}`} className="swatch" aria-label={`Colour of ${c.name}`} title="Change colour" value={c.colour.toLowerCase()}
                    onClick={(e) => e.stopPropagation()} onChange={(e) => edit(setColour(script, c.id, e.target.value))} />
                  {renaming === c.id
                    ? <CharacterName character={c} onDone={(n) => { if (n !== null && n.trim()) edit(renameCharacter(script, c.id, n.trim())); setRenaming(null); }} />
                    : (
                      <button type="button" className="ed-name" title="Rename" aria-label={`Rename ${c.name}`} style={{ color: c.colour }}
                        onClick={(e) => { e.stopPropagation(); setSelChar(c.id); setRenaming(c.id); }}>
                        {c.name}
                      </button>
                    )}
                </div>
              ))}
              {script.characters.length === 0 && <div className="editor-empty">No characters yet. Press Add to make one.</div>}
            </div>
          </div>
          <Splitter label="Resize characters table" axis="y" value={sizes.ch} min={LIMITS.ch[0]} max={LIMITS.ch[1]} onChange={size("ch")} />
          <div className="phd"><span>Lines</span><span className="lbl" style={{ fontWeight: 400 }}>{lines.length}</span></div>
          <div className="ed-tools">
            <div style={{ position: "relative", flex: 1, maxWidth: 220 }}>
              <span style={{ position: "absolute", left: 8, top: 7, color: "var(--muted)" }}><Icon name="search" /></span>
              <input className="fld" type="search" aria-label="Search lines" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 30 }} />
            </div>
            <span style={{ flex: 1 }} />
            {speech && <button type="button" className="tb" onClick={() => setFinding(true)} title="Find characters and lines in the video"><Icon name="find" />Find lines</button>}
            <button type="button" className="tb" disabled={!canSplit} onClick={() => split()} title="Split the line at the playhead"><Icon name="split" />Split</button>
            <button type="button" className="tb" disabled={!line || at >= lines.length - 1} onClick={() => mergeNext()} title="Merge the line with the next one"><Icon name="merge" />Merge</button>
            <button type="button" className="tb" onClick={() => addAt(selChar ?? line?.character ?? null, time)} disabled={lengthMs < 200} aria-label="Add line"><Icon name="plus" />Add</button>
            <button type="button" className="tb" disabled={!line} aria-label="Remove line" onClick={() => remove()}><Icon name="trash" />Remove</button>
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
                <span>Move the playhead to where someone speaks and press Add, or double-click the timeline.</span>
              </div>
            )}
          </div>
        </section>
        <Splitter label="Resize lines panel" axis="x" value={sizes.w} min={LIMITS.w[0]} max={LIMITS.w[1]} onChange={size("w")} />
        <div className="editor-side">
          <div className="stage">
            {video
              ? <video ref={player} src={video} preload="auto" aria-label={`${project.name} video`} onClick={togglePlay}
                onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime * 1000)} />
              : <span style={{ color: "#C9CED6", padding: 24 }}>{videoError || "Loading the video…"}</span>}
            {line?.text && <span className="stage-sub">{line.text}</span>}
          </div>
          <div className="stage-bar">
            <button type="button" className="tp" aria-label="Previous line" title="Previous line" disabled={at <= 0} onClick={() => step(-1)}><Icon name="prev" /></button>
            <button type="button" className="tp" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause (Space)" : "Play (Space)"} onClick={togglePlay} style={{ color: "#FFFFFF" }}><Icon name={playing ? "pause" : "play"} /></button>
            <button type="button" className="tp" aria-label="Next line" title="Next line" disabled={at >= lines.length - 1} onClick={() => step(1)}><Icon name="next" /></button>
            <button type="button" className="tp" aria-label="Loop line" title="Loop the selected line" aria-pressed={loop}
              style={{ color: loop ? "#8AB8FF" : undefined }} onClick={() => setLoop((x) => !x)}><Icon name="loop" /></button>
            <span className="mono" data-time style={{ marginLeft: 8, color: "#FFFFFF" }}>{clock(time)}</span>
            <span className="mono" style={{ color: "#7D8592" }}>&nbsp;/ {length(project.lengthMs)}</span>
            <span style={{ flex: 1 }} />
            <button type="button" className="tp" aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"} aria-pressed={muted} onClick={() => setMuted((m) => !m)}
              style={{ color: muted ? "#FF8A93" : undefined }}><Icon name={muted ? "mute" : "volume"} /></button>
            <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(e) => setVolume(Number(e.target.value))} style={{ width: 96 }} />
            <span className="mono" data-volume style={{ width: 36, textAlign: "right", color: "#C9CED6" }}>{muted ? 0 : Math.round(volume * 100)}%</span>
          </div>
          <div className="ed-side-body">
            {line ? (
              <LineForm key={line.id} line={line} n={at + 1} count={lines.length} script={script} time={time} lengthMs={lengthMs}
                onChange={edit} onStep={step} onPlay={() => playLine()} />
            ) : (
              <p className="lbl" style={{ margin: 0 }}>Pick a line in the list or on the timeline, or press Add under Lines.</p>
            )}
          </div>
        </div>
      </div>
      <Splitter label="Resize timeline" axis="y" sign={-1} value={sizes.tl} min={LIMITS.tl[0]} max={LIMITS.tl[1]} onChange={size("tl")} />
      <div style={{ height: sizes.tl, flexShrink: 0, display: "flex", minHeight: 0 }}>
        <Timeline script={script} lengthMs={lengthMs} timeMs={time} selected={selLine} waveform={wave} act={{
          seek, select: pick, change, addAt, play: playLine, split, mergeNext, remove,
          renameCharacter: (c) => { setSelChar(c.id); setRenaming(c.id); },
          pickColour,
          mergeCharacter: (from, into) => { edit(mergeCharacters(script, from.id, into.id)); setSelChar(into.id); },
        }} />
      </div>
      <footer className="footer">
        <button type="button" className="tb" onClick={onBack}><Icon name="back" />Projects</button>
        <div className="footer-status">
          {error
            ? <span role="alert" className="err" style={{ margin: 0 }}>{error}</span>
            : <span role="status" style={{ color: dirty ? "var(--warn)" : undefined }}>{dirty ? "Not saved" : status}</span>}
        </div>
        <button type="button" className="btn" disabled={!dirty || saving} onClick={discard}>Discard</button>
        <button type="button" className="btn pri" disabled={!dirty || saving} onClick={() => void save()}>Save</button>
      </footer>
      {finding && speech && (
        <FindLinesDialog speech={speech} projectId={project.id} lineCount={lines.length} onClose={() => setFinding(false)}
          onDone={(s) => { edit(s); setSelLine(s.lines[0]?.id ?? null); setSelChar(null); setFinding(false); }} />
      )}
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
        onFocus={(e) => e.currentTarget.select()} onChange={(e) => setV(e.target.value)} onBlur={() => onDone(v)}
        onKeyDown={(e) => { if (e.key === "Enter") onDone(v); else if (e.key === "Escape") { e.stopPropagation(); onDone(null); } }} />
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
