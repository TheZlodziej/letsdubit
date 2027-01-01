// A player's lines in a party, each with its clip: for Record (DUB-12) and to play their takes (DUB-209).
import { useEffect, useMemo, useState } from "react";
import type { Character, ClipFile, PlayerPort, Project, ProjectsPort, Role } from "../../ports";
import type { PartyTakes } from "./partyTakes";
import { clipLoudness, clipPeaks } from "./clipPeaks";
import { t } from "../../language";

export interface PartySource {
  player: PlayerPort;
  /** Every character and its colour, from the party (Jakub, 20 Dec: no filter, no colours in a player's Record). */
  roles?: Role[];
  /** My lines the host has a kept take of already (DUB-123). */
  kept?: string[];
  /** This game's takes; they outlive this screen (DUB-38). */
  takes: PartyTakes;
  code: string;
}

/** null until the clips are read. */
export function usePartyLines({ player, roles, kept, takes, code }: PartySource) {
  const [clips, setClips] = useState<ClipFile[] | null>(null);
  // Before Record opens, which waits for the clips.
  useEffect(() => takes.setKept(kept ?? []), [takes, kept]);
  useEffect(() => {
    let on = true;
    (player.clips?.() ?? Promise.resolve([])).then((c) => on && setClips(c), () => on && setClips([]));
    return () => { on = false; };
  }, [player]);
  // A clip's line names its character; only these, so roles' kept counts changing don't reload Record.
  const named = JSON.stringify((roles ?? []).filter((r) => clips?.some((c) => c.line.character === r.name)).map((r) => [r.name, r.colour]));
  return useMemo(() => {
    if (!clips) return null;
    const characters: Character[] = (JSON.parse(named) as [string, string][]).map(([name, colour]) => ({ id: name, name, colour }));
    const lines = clips.map((c) => ({ ...c.line })).sort((a, b) => a.startMs - b.startMs);
    const project: Project = { id: "party", name: t("nav.party_code", { code }), lengthMs: 0, editedMs: 0, state: "ready", percent: null };
    // Only what Record reads: the lines. The video comes from each line's clip.
    const projects = { script: async () => ({ characters, lines }) } as unknown as ProjectsPort;
    // Each line's own part of its clip, read once.
    const loudness = new Map<string, Promise<number | null>>();
    takes.setLines(lines, (id) => {
      const c = clips.find((x) => x.line.id === id);
      if (!c) return Promise.resolve(null);
      if (!loudness.has(id)) loudness.set(id, clipLoudness(c.url, c.leadMs, c.leadMs + c.line.endMs - c.line.startMs));
      return loudness.get(id)!;
    });
    const byLine = new Map(clips.map((c) => [c.line.id, { url: c.url, leadMs: c.leadMs, peaks: () => clipPeaks(c.url), voice: Uint8Array.from(c.voice ?? []) }]));
    return { any: clips.length > 0, project, projects, clip: (id: string) => byLine.get(id) ?? null };
  }, [clips, code, takes, named]);
}
