import type { Mic } from "./useMic";
import { TestMic } from "./TestMic";
import { Select } from "../../components/Select";
import { Icon } from "../../components/Icon";

function Meter({ level, label, segments }: { level: number; label: string; segments: number }) {
  const lit = Math.round(Math.min(1, Math.max(0, level)) * segments);
  return (
    <div className="meter" role="img" aria-label={label}>
      {Array.from({ length: segments }, (_, k) => <span key={k} className={k < lit ? "on" : undefined} />)}
    </div>
  );
}

const MIC_HELP: Record<Exclude<Mic["state"], "allowed">, string> = {
  asking: "Asking for your microphone…",
  blocked: "Let's dub it! needs your microphone to record your lines.",
  missing: "No microphone found. Plug one in, then try again.",
};

/** The device, its level, Test mic and Hear myself. */
export function MicPicker({ mic, id, segments = 20 }: { mic: Mic; id: string; /** Of the level; more where it's wide. */ segments?: number }) {
  if (mic.state === "asking") return <span role="status" className="lbl">{MIC_HELP.asking}</span>;
  // Blocked or missing (DUB-35): the picker shows off, Try again asks again, a red line says why.
  if (mic.state !== "allowed") return (
    <>
      <div className="row">
        <Select id={id} value="" onChange={() => {}} disabled placeholder="Default microphone" options={[]} />
        <button type="button" className="btn" onClick={mic.retry}><Icon name="retry" />Try again</button>
      </div>
      <span role="alert" className="err" style={{ marginTop: 0 }}>{MIC_HELP[mic.state]}</span>
    </>
  );
  return (
    <>
      <Select id={id} value={mic.device ?? ""} onChange={(v) => mic.choose(v)} placeholder="Default microphone"
        options={mic.devices.length === 0 ? [{ value: "", label: "Default microphone" }] : mic.devices.map((d) => ({ value: d.id, label: d.label || "Microphone" }))} />
      <Meter level={mic.level} label="Input level" segments={segments} />
      {mic.port && <TestMic port={mic.port} />}
    </>
  );
}

/** Microphone with its label above (Join a party, the lobbies, setup). No Allowed label (DUB-35). */
export function MicField({ mic }: { mic: Mic }) {
  return (
    <div>
      <label className="ilb" htmlFor="mic">Microphone</label>
      <div className="mic"><MicPicker mic={mic} id="mic" /></div>
    </div>
  );
}
