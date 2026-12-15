import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNote } from "../../components/useNote";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import { Menu, type MenuItem } from "../../components/Menu";
import { ClipDialog } from "./ClipDialog";
import { joined, partsWithout } from "../editor/cuts";
import type { Character, Line, Project, ProjectsPort, Script } from "../../ports";
import { Splitter } from "../editor/Splitter";
import { Timeline } from "../editor/Timeline";
import {
  addCharacter, addLine, clock, mergeCharacters, mergeLines, mergeWithNext, removeLines, parseClock, removeCharacter, removeLine, renameCharacter, sameScript, setColour, setIn, setOut,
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
const LINE_COLS = "24px 32px 88px 100px minmax(0, 1fr)";

export function EditorScreen({ project, projects, onDirty, onBack }: {
  project: Project; projects: ProjectsPort; onDirty: (dirty: boolean) => void; onBack: () => void;
}) {
  const lengthMs = project.lengthMs ?? 0;
  const [video, setVideo] = useState<string | null>(null);
  const [videoError, setVideoError] = useState("");
  const [wave, setWave] = useState<Uint8Array | null>(null);
  const [saved, setSaved] = useState<Script | null>(null);
  const [script, setScript] = useState<Script>(EMPTY);
  const [selLine, setSelLine] = useState<string | null>(null);
  // Lines ticked for Merge or Remove together (Ctrl+click, Shift+click or the boxes).
  const [ticked, setTicked] = useState<string[]>([]);
  const [menu, setMenu] = useState<{ x: number; y: number; label: string; items: MenuItem[] } | null>(null);
  const [clipping, setClipping] = useState(false);
  // Parts marked on the timeline to cut out (playback time), made in one go by Apply.
  const [cuts, setCuts] = useState<[number, number][]>([]);
  const [applying, setApplying] = useState(false);
  const applyCuts = async () => {
    if (!projects || !cuts.length) return;
    const whole: [number, number][] = project.clip?.parts ?? [[0, project.lengthMs ?? lengthMs]];
    const parts = partsWithout(whole, cuts);
    if (!parts.length) return setError("That would cut out the whole video. Keep at least 1 second.");
    setApplying(true);
    setError("");
    try {
      // Unsaved changes go first, so the lines that move are the ones on screen.
      if (dirty) setSaved(await projects.saveScript(project.id, script));
      await projects.recut(project.id, parts);
      onBack();
    } catch (err) {
      setError(String(err));
      setApplying(false);
    }
  };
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
  const [status, setStatus] = useNote();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [sizes, setSizes] = useState<Sizes>(loadSizes);
  const player = useRef<HTMLVideoElement>(null);
  /** Play line: where to stop. */
  const span = useRef<{ from: number; to: number } | null>(null);
  /** Loop: the picked line, read while playing. */
  const looping = useRef<Line | null>(null);

  const dirty = saved !== null && !sameScript(script, saved);
  const size = (k: keyof Sizes) => (v: number) => setSizes((s) => { const n = { ...s, [k]: v }; localStorage.setItem(SIZES, JSON.stringify(n)); return n; });

  useEffect(() => {
    let live = true;
    projects.videoUrl(project.id).then((u) => live && setVideo(u), (e) => live && setVideoError(String(e)));
    projects.script(project.id).then((s) => { if (live) { setSaved(s); setScript(s); past.current = []; future.current = []; } }, (e) => live && setError(String(e)));
    projects.waveform(project.id).then((w) => live && setWave(w), () => undefined);
    return () => { live = false; };
  }, [projects, project.id]);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  useEffect(() => { if (player.current) { player.current.volume = volume; player.current.muted = muted; } }, [volume, muted, video]);

  const lines = script.lines;
  const line = lines.find((l) => l.id === selLine) ?? null;
  const at = line ? lines.indexOf(line) : -1;
  looping.current = loop ? line : null;

  // The playhead follows the video smoothly while it plays; a line plays to its Out, or loops.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const v = player.current;
      if (v) {
        const ms = v.currentTime * 1000;
        const sp = span.current, l = looping.current;
        if (l) {
          // Loop: keep going round the picked line, wherever the playhead is put.
          if (ms >= l.endMs || ms < l.startMs - 50) v.currentTime = l.startMs / 1000;
        } else if (sp && ms >= sp.to) { v.pause(); span.current = null; }
        setTime(v.currentTime * 1000);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const seek = useCallback((ms: number) => {
    const t = Math.max(0, Math.min(lengthMs, ms));
    setTime(t);
    span.current = null;
    if (player.current) player.current.currentTime = t / 1000;
  }, [lengthMs]);
  const togglePlay = useCallback(() => {
    const v = player.current;
    if (!v) return;
    if (v.paused) void v.play()?.catch?.(() => undefined);
    else v.pause();
  }, []);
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

  // Undo (Ctrl+Z) and redo (Ctrl+Y, Ctrl+Shift+Z). Changes with the same `key` in a row are one
  // step: a whole drag, or typing in one line's text (until a pause of 1.5 s).
  const current = useRef(script);
  current.current = script;
  const past = useRef<Script[]>([]);
  const future = useRef<Script[]>([]);
  const last = useRef({ key: "", at: 0 });
  const record = (prev: Script, key = "") => {
    const now = Date.now();
    const same = key !== "" && key === last.current.key && (key.startsWith("drag") || now - last.current.at < 1500);
    if (!same) { past.current.push(prev); if (past.current.length > 200) past.current.shift(); }
    future.current = [];
    last.current = { key, at: now };
  };
  const edit = (s: Script, key?: string) => { record(current.current, key); current.current = s; setScript(s); setStatus(""); setError(""); };
  const change = (f: (s: Script) => Script, key?: string) => edit(f(current.current), key);
  const undo = (back: boolean) => {
    const [from, to] = back ? [past.current, future.current] : [future.current, past.current];
    const s = from.pop();
    if (!s) return setStatus(back ? "Nothing to undo" : "Nothing to redo");
    to.push(current.current);
    last.current = { key: "", at: 0 };
    current.current = s;
    setScript(s);
    setStatus(back ? "Undone (Ctrl+Y to redo)" : "Redone");
  };
  const pick = (l: Line) => { setSelLine(l.id); if (l.character) setSelChar(l.character); seek(l.startMs); };
  const tick = (l: Line) => setTicked((t) => {
    // The selected line joins the first tick, so Ctrl+click on a second line ticks both.
    const base = t.length === 0 && selLine && selLine !== l.id ? [selLine] : t;
    return base.includes(l.id) ? base.filter((x) => x !== l.id) : [...base, l.id];
  });
  const tickTo = (l: Line) => {
    const a = lines.findIndex((x) => x.id === selLine), b = lines.indexOf(l);
    if (a < 0) return tick(l);
    setTicked(lines.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id));
  };
  const charMenu = (x: number, y: number, c: Character) => setMenu({
    x, y, label: `Actions for ${c.name}`, items: [
      { label: "Rename", icon: "edit", onSelect: () => { setSelChar(c.id); setRenaming(c.id); } },
      { label: "Change colour", icon: "palette", onSelect: () => pickColour(c) },
      ...script.characters.filter((o) => o.id !== c.id).map((o) => ({ label: `Merge into ${o.name}`, icon: "merge" as const, onSelect: () => mergeChar(c, o) })),
      { label: "Remove", icon: "trash", danger: true, onSelect: () => onRemoveCharacter(c.id) },
    ],
  });
  const mergeChar = (from: Character, into: Character) => {
    edit(mergeCharacters(script, from.id, into.id));
    setSelChar(into.id);
    setStatus(`Merged ${from.name} into ${into.name}`);
  };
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
    if (ticked.length >= 2) {
      const s = mergeLines(script, ticked);
      const first = script.lines.find((x) => ticked.includes(x.id));
      if (s && first) { edit(s); setSelLine(first.id); setTicked([]); setStatus(`Merged ${ticked.length} lines`); }
      return;
    }
    const s = l && mergeWithNext(script, l.id);
    if (s && l) { edit(s); setSelLine(l.id); }
  };
  const remove = (l: Line | null = line) => {
    if (ticked.length >= 2) {
      const left = lines.filter((x) => !ticked.includes(x.id));
      edit(removeLines(script, ticked));
      setSelLine(left.find((x) => x.startMs >= (line?.startMs ?? 0))?.id ?? left[left.length - 1]?.id ?? null);
      setStatus(`Removed ${ticked.length} lines`);
      setTicked([]);
      return;
    }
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
      if (document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")) return;
      const z = e.key === "z" || e.key === "Z", y = e.key === "y" || e.key === "Y";
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (z || y)) {
        // The search box keeps its own undo; everywhere else it's the script's.
        if ((e.target as HTMLElement | null)?.closest?.("input[type=search]")) return;
        e.preventDefault();
        (e.target as HTMLElement | null)?.blur?.();
        undo(z && !e.shiftKey);
        return;
      }
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); step(e.key === "ArrowUp" ? -1 : 1); }
      else if (e.key === " ") { e.preventDefault(); togglePlay(); }
      else if (line && (e.key === "i" || e.key === "I")) change((s) => setIn(s, line.id, time));
      else if (line && (e.key === "o" || e.key === "O")) change((s) => setOut(s, line.id, time, lengthMs));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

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
  const discard = () => { if (saved) edit(saved); setError(""); setRenaming(null); };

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
              <button type="button" className="tb" disabled={!ch || script.characters.length < 2} aria-label="Merge character" aria-haspopup="menu"
                title="Give the character's lines to another one and remove it"
                onClick={(e) => { if (!ch) return; const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 4, label: `Merge ${ch.name} into`, items: script.characters.filter((o) => o.id !== ch.id).map((o) => ({ label: `Merge into ${o.name}`, icon: "merge" as const, onSelect: () => mergeChar(ch, o) })) }); }}>
                <Icon name="merge" />Merge
              </button>
              <button type="button" className="tb" onClick={onAddCharacter} aria-label="Add character"><Icon name="plus" />Add</button>
              <button type="button" className="tb" disabled={!ch} onClick={() => ch && onRemoveCharacter(ch.id)} aria-label="Remove character"><Icon name="trash" />Remove</button>
            </div>
            <div className="th" style={{ gridTemplateColumns: "36px 64px minmax(0, 1fr)" }}><span>#</span><span>Colour</span><span>Name</span></div>
            <div role="listbox" aria-label="Characters" className="ed-chars">
              {script.characters.map((c, i) => (
                <div key={c.id} role="option" aria-selected={c.id === selChar} className="ed-row" style={{ gridTemplateColumns: "36px 64px minmax(0, 1fr)" }}
                  onClick={() => setSelChar(c.id)}
                  onContextMenu={(e) => { e.preventDefault(); setSelChar(c.id); charMenu(e.clientX, e.clientY, c); }}>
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
              {script.characters.length === 0 && (
                <div className="empty">
                  <strong>No characters yet</strong>
                  <span>Press Add to make one.</span>
                </div>
              )}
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
            <button type="button" className="tb" disabled={!canSplit} onClick={() => split()} title="Split the line at the playhead"><Icon name="split" />Split</button>
            <button type="button" className="tb" disabled={ticked.length < 2 && (!line || at >= lines.length - 1)} onClick={() => mergeNext()}
              title={ticked.length >= 2 ? "Merge the ticked lines into one" : "Merge the line with the next one (tick lines to merge several)"}><Icon name="merge" />{ticked.length >= 2 ? `Merge ${ticked.length}` : "Merge"}</button>
            <button type="button" className="tb" onClick={() => addAt(selChar ?? line?.character ?? null, time)} disabled={lengthMs < 200} aria-label="Add line"><Icon name="plus" />Add</button>
            <button type="button" className="tb" disabled={!line && ticked.length < 2} aria-label={ticked.length >= 2 ? `Remove ${ticked.length} lines` : "Remove line"} onClick={() => remove()}><Icon name="trash" />{ticked.length >= 2 ? `Remove ${ticked.length}` : "Remove"}</button>
          </div>
          <div className="th" style={{ gridTemplateColumns: LINE_COLS }}>
            <input type="checkbox" className="tick" aria-label="Tick all lines" checked={lines.length > 0 && ticked.length === lines.length}
              onChange={(e) => setTicked(e.target.checked ? lines.map((l) => l.id) : [])} />
            <span>#</span><span>In</span><span>Character</span><span>Text</span>
          </div>
          <div role="listbox" aria-label="Lines" className="ed-lines">
            {shown.map(({ l, n }) => {
              const c = who(l.character);
              return (
                <div key={l.id} role="option" tabIndex={-1} aria-selected={l.id === selLine} data-ticked={ticked.includes(l.id) || undefined} className="ed-row" style={{ gridTemplateColumns: LINE_COLS }}
                  onClick={(e) => { if (e.ctrlKey || e.metaKey) tick(l); else if (e.shiftKey) tickTo(l); else { setTicked([]); pick(l); } }}>
                  <input type="checkbox" className="tick" aria-label={`Tick line ${n}`} checked={ticked.includes(l.id)}
                    onClick={(e) => e.stopPropagation()} onChange={() => tick(l)} />
                  <span className="mono" style={{ color: "var(--muted)" }}>{n}</span>
                  <span className="mono" style={{ color: "var(--text-2)" }}>{clock(l.startMs)}</span>
                  <span className="ed-cut" style={{ color: c?.colour ?? "var(--muted)", fontWeight: 500 }}>{c?.name ?? "Nobody"}</span>
                  <span className="ed-cut" style={{ color: l.text ? undefined : "var(--muted)" }}>{l.text || "No text"}</span>
                </div>
              );
            })}
            {lines.length === 0 && (
              <div className="empty">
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
                onContextMenu={(e) => e.preventDefault()}
                onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime * 1000)} />
              : <span style={{ color: "#C9CED6", padding: 24 }}>{videoError || "Loading the video…"}</span>}
            {/* What would show at this moment; the picked line, when it's one of them, stands out. */}
            <span className="stage-subs">
              {lines.filter((l) => l.text && l.startMs <= time && time < l.endMs).map((l) => (
                <span key={l.id} className="stage-sub" data-picked={l.id === selLine || undefined}>{l.text}</span>
              ))}
            </span>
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
            <button type="button" className="tb stage-tb" disabled={dirty || !projects} onClick={() => setClipping(true)}
              title={dirty ? "Save your changes first" : "Change the clip's start and end, or cut parts out"}><Icon name="split" />Clip</button>
            <button type="button" className="tp" aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"} aria-pressed={muted} onClick={() => setMuted((m) => !m)}
              style={{ color: muted ? "#FF8A93" : undefined }}><Icon name={muted ? "mute" : "volume"} /></button>
            <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(e) => setVolume(Number(e.target.value))} style={{ width: 96 }} />
            <span className="mono" data-volume style={{ width: 36, textAlign: "right", color: "#C9CED6" }}>{muted ? 0 : Math.round(volume * 100)}%</span>
          </div>
          <div className="ed-side-body">
            {line ? (
              <LineForm key={line.id} line={line} script={script} time={time} lengthMs={lengthMs} onChange={edit} />
            ) : (
              <div className="empty">
                <strong>No line picked</strong>
                <span>Pick a line in the list or on the timeline, or press Add under Lines.</span>
              </div>
            )}
          </div>
        </div>
      </div>
      <Splitter label="Resize timeline" axis="y" sign={-1} value={sizes.tl} min={LIMITS.tl[0]} max={LIMITS.tl[1]} onChange={size("tl")} />
      <div style={{ height: sizes.tl, flexShrink: 0, display: "flex", minHeight: 0 }}>
        <Timeline script={script} lengthMs={lengthMs} timeMs={time} selected={selLine} waveform={wave} cuts={cuts}
          cutting={cuts.length > 0 && (
            <>
              <button type="button" className="btn pri" style={{ marginLeft: 8, height: 26 }} disabled={applying || !projects} onClick={() => void applyCuts()}
                title="Make the video without the marked parts; the lines move with it">{`Apply ${cuts.length === 1 ? "cut" : `${cuts.length} cuts`}`}</button>
              <button type="button" className="tb" disabled={applying} onClick={() => setCuts([])}>Clear</button>
            </>
          )}
          act={{
          cutOut: projects ? (span) => { setCuts((c) => joined([...c, span])); setStatus(`Marked ${clock(span[0])} to ${clock(span[1])} to cut out. Apply when you're done.`); } : undefined,
          keepPart: (i) => setCuts((c) => c.filter((_, j) => j !== i)),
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
            : <span role="status">{status}{status && dirty && " · "}{dirty && <span style={{ color: "var(--warn)" }}>Not saved</span>}</span>}
        </div>
        <button type="button" className="btn" disabled={!dirty || saving} onClick={discard}>Discard</button>
        <button type="button" className="btn pri" disabled={!dirty || saving} onClick={() => void save()}>Save</button>
      </footer>
      {clipping && projects && (
        <ClipDialog project={project} onClose={() => setClipping(false)}
          onKeep={async (parts) => { await projects.recut(project.id, parts); onBack(); }} />
      )}
      {menu && <Menu label={menu.label} at={menu} items={menu.items} onClose={() => setMenu(null)} />}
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

/** The selected line: character, text, In, Out. Times are typed (Enter or leaving the field), nudged by 0.5 s or with ↑ ↓ by 0.1 s, or set to the playhead. */
function LineForm({ line, script, time, lengthMs, onChange }: {
  line: Line; script: Script; time: number; lengthMs: number; onChange: (s: Script, key?: string) => void;
}) {
  const who = script.characters.find((c) => c.id === line.character);
  return (
    <section aria-label="Selected line" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <label className="ilb" htmlFor="ln-who">Character</label>
        <span className="who-pick" style={{ ["--c" as string]: who?.colour ?? "transparent" }}>
          <select id="ln-who" className="fld" value={line.character ?? ""} style={{ color: who?.colour }}
            onChange={(e) => onChange(updateLine(script, line.id, { character: e.target.value || null }))}>
            <option value="" style={{ color: "var(--text)" }}>Nobody</option>
            {script.characters.map((c) => <option key={c.id} value={c.id} style={{ color: c.colour }}>{c.name}</option>)}
          </select>
        </span>
      </div>
      <div>
        <label className="ilb" htmlFor="ln-text">Text</label>
        <textarea id="ln-text" className="fld" rows={2} maxLength={500} value={line.text} placeholder="What they say"
          style={{ height: "auto", padding: "8px 10px", fontSize: 15, lineHeight: 1.4, resize: "vertical" }}
          onChange={(e) => onChange(updateLine(script, line.id, { text: e.target.value }), `text:${line.id}`)} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 14, maxWidth: 640 }}>
        <TimeField id="ln-in" label="In" ms={line.startMs} onSet={(ms) => onChange(setIn(script, line.id, ms))} playhead={time} />
        <TimeField id="ln-out" label="Out" ms={line.endMs} onSet={(ms) => onChange(setOut(script, line.id, ms, lengthMs))} playhead={time} />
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
        <button type="button" className="btn mono nudge" aria-label={`${label} −0.5 s`} title={`Move ${label} earlier by 0.5 s`}
          onClick={() => onSet(Math.max(0, ms - 500))}>−0.5</button>
        <input id={id} className="fld mono" value={text} aria-invalid={bad || undefined} aria-describedby={bad ? `${id}-e` : undefined}
          onChange={(e) => { setText(e.target.value); setBad(false); }} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); onSet(ms + (e.key === "ArrowUp" ? 100 : -100)); }
          }} />
        <button type="button" className="btn mono nudge" aria-label={`${label} +0.5 s`} title={`Move ${label} later by 0.5 s`}
          onClick={() => onSet(ms + 500)}>+0.5</button>
        <button type="button" className="btn" style={{ width: 30, padding: 0, justifyContent: "center", flexShrink: 0 }}
          aria-label={`Set ${label} to playhead`} title={`Set ${label} to playhead (${label[0]})`} onClick={() => onSet(playhead)}><Icon name="pin" /></button>
      </div>
      {bad && <span id={`${id}-e`} className="err">Type a time like 1:23.4</span>}
    </div>
  );
}
