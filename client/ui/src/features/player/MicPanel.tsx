import type { Mic } from "./useMic";
import { TestMic } from "./TestMic";
import { Select } from "../../components/Select";
import { Icon } from "../../components/Icon";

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
  blocked: "Let's dub it! needs your microphone to record your lines.",
  missing: "No microphone found. Plug one in, then try again.",
};

/** Device picker and level meter (P1 and P2). */
export function MicPicker({ mic, id, label, meterHeight, test = false }: { mic: Mic; id?: string; label?: string; meterHeight?: number; test?: boolean }) {
  if (mic.state === "asking") return <span role="status" className="lbl">{MIC_HELP.asking}</span>;
  // Blocked or missing (DUB-35): the picker shows off, Try again asks again, a red line says why.
  if (mic.state !== "allowed") return (
    <>
      <span style={{ display: "flex", gap: 6 }}>
        <Select id={id} label={label} value="" onChange={() => {}} disabled placeholder="Default microphone" options={[]} style={{ flex: 1, minWidth: 0 }} />
        <button type="button" className="btn" onClick={mic.retry}><Icon name="redo" size={14} />Try again</button>
      </span>
      <span role="alert" className="err" style={{ marginTop: 0 }}>{MIC_HELP[mic.state]}</span>
    </>
  );
  return (
    <>
      <Select id={id} label={label} value={mic.device ?? ""} onChange={(v) => mic.choose(v)} placeholder="Default microphone"
        options={mic.devices.length === 0 ? [{ value: "", label: "Default microphone" }] : mic.devices.map((d) => ({ value: d.id, label: d.label || "Microphone" }))} />
      <Meter level={mic.level} label="Input level" height={meterHeight} />
      {test && mic.port && <TestMic port={mic.port} />}
    </>
  );
}

/** Microphone label, picker and meter (Join a party, Settings, setup wizard). No Allowed label (DUB-35). */
export function MicField({ mic, label = true }: { mic: Mic; label?: boolean }) {
  return (
    <div>
      {label && <label className="ilb" htmlFor="mic">Microphone</label>}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}><MicPicker mic={mic} id="mic" test /></div>
    </div>
  );
}
