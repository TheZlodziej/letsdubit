// Who played whom, and how many takes each character took (Jakub, 17 Dec 23:54: "fun stats").
import type { Role } from "../ports";

const takes = (n: number) => (n === 1 ? "1 take" : `${n} takes`);

export function CastTakes({ roles }: { roles: Pick<Role, "name" | "colour" | "playedBy" | "takes">[] }) {
  const by = new Map<string, number>();
  for (const r of roles) if (r.playedBy && r.takes) by.set(r.playedBy, (by.get(r.playedBy) ?? 0) + r.takes);
  const most = [...by].sort((a, b) => b[1] - a[1])[0];
  return (
    <>
      <div className="phd" style={{ marginTop: 12 }}><span>Cast</span></div>
      {most && <div className="lbl" style={{ padding: "8px 12px 0" }}>Most takes: {most[0]}, {most[1]}</div>}
      <ul aria-label="Cast" className="result-cast">
        {roles.map((r) => (
          <li key={r.name}>
            <span style={{ display: "inline-block", width: 12, height: 12, background: r.colour }} aria-hidden="true" />
            <span>{r.name}</span>
            <span className="lbl">{r.playedBy ?? "Original voice"}</span>
            <span className="lbl mono c-num">{r.playedBy && r.takes ? takes(r.takes) : ""}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
