// P3 Record for a player in a party (DUB-12): their lines, each from its clip; kept takes go to the host.
import { useEffect, useMemo, useState } from "react";
import type { ClipFile, MicPort, PlayerPort, Project, ProjectsPort } from "../../ports";
import { RecordScreen } from "./RecordScreen";
import { PartyTakes } from "./partyTakes";
import { clipPeaks } from "./clipPeaks";

interface Props {
  player: PlayerPort;
  code: string;
  mic: MicPort;
  deviceId: string | null;
  onDone: () => void;
  onMic?: (deviceId: string) => void;
  onSettings: () => void;
}

export function PartyRecord({ player, code, mic, deviceId, onMic, onDone, onSettings }: Props) {
  const [clips, setClips] = useState<ClipFile[] | null>(null);
  useEffect(() => {
    let on = true;
    (player.clips?.() ?? Promise.resolve([])).then((c) => on && setClips(c), () => on && setClips([]));
    return () => { on = false; };
  }, [player]);
  const parts = useMemo(() => {
    if (!clips) return null;
    const lines = clips.map((c) => ({ ...c.line })).sort((a, b) => a.startMs - b.startMs);
    const project: Project = { id: "party", name: `Party ${code}`, lengthMs: 0, editedMs: 0, state: "ready", percent: null };
    // Only what Record reads: the lines. The video comes from each line's clip.
    const projects = { script: async () => ({ characters: [], lines }) } as unknown as ProjectsPort;
    const takes = new PartyTakes(lines, (line, at, rec, tries) => void player.sendTake?.(line, at, rec, tries));
    const byLine = new Map(clips.map((c) => [c.line.id, { url: c.url, leadMs: c.leadMs, peaks: () => clipPeaks(c.url) }]));
    return { project, projects, takes, clip: (id: string) => byLine.get(id) ?? null };
  }, [clips, code, player]);
  if (!parts) return null;
  if (clips!.length === 0) {
    return <main className="main"><div className="empty"><span>No clips yet. They arrive once the host gives you a part.</span></div></main>;
  }
  return <RecordScreen party project={parts.project} projects={parts.projects} takes={parts.takes} mic={mic} deviceId={deviceId}
    clips={parts.clip} onMic={onMic} onDone={onDone} onSettings={onSettings} />;
}
