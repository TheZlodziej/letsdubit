import type { Mic } from "./useMic";
import { TestMic } from "./TestMic";

const SEGMENTS = 20;

export function Meter({ level, label, height = 6 }: { level: number; label: string; height?: number }) {
  const lit = Math.round(Math.min(1, Math.max(0, level)) * SEGMENTS);
  return (
    <div className="meter" aria-label={label} style={{ height }}>
      {Array.from({ length: SEGMENTS }, (_, k) => <span key={k} className={k < lit ? "on" : undefined} />)}
    </div>
  );
}

export const MIC_HELP: Record<Exclude<Mic["state"], "allowed">, string> = {
  asking: "Asking for your microphone…",
  blocked: "Allow the microphone for this site in your browser's site settings, then reload the page.",
  missing: "No microphone found. Plug one in, then reload the page.",
};

/** Device picker and level meter (P1 and P2). */
export function MicPicker({ mic, id, label, meterHeight, test = false }: { mic: Mic; id?: string; label?: string; meterHeight?: number; test?: boolean }) {
  if (mic.state !== "allowed") return <span role="alert" className="lbl">{MIC_HELP[mic.state]}</span>;
  return (
    <>
      <select id={id} aria-label={label} className="fld" style={{ height: 36 }} value={mic.device ?? ""}
        onChange={(e) => mic.choose(e.target.value)}>
        {mic.devices.length === 0 && <option value="">Default microphone</option>}
        {mic.devices.map((d) => <option key={d.id} value={d.id}>{d.label || "Microphone"}</option>)}
      </select>
      <Meter level={mic.level} label="Input level" height={meterHeight} />
      {test && mic.port && <TestMic port={mic.port} />}
    </>
  );
}
