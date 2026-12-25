import type { Browser } from "../../ports";
import type { Mic } from "./useMic";
import { micOptions } from "./micOptions";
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

/** How to allow a blocked microphone, as each browser has it (DUB-129). Safari asks again on Try again, unless the
 *  website's own setting says Deny; Firefox asks once the block is removed. */
const ALLOW: Record<Browser, string> = {
  safari: "Press Try again and allow it. If Safari doesn't ask, press the icon next to the address, then Website Settings, and allow Microphone.",
  firefox: "Press the icon next to the address, remove the block on the microphone, then press Try again.",
  other: "Press the icon next to the address, allow it, then press Try again.",
};

/** The device, its level, Test mic and Hear myself. */
export function MicPicker({ mic, id, segments = 20 }: { mic: Mic; id: string; /** Of the level; more where it's wide. */ segments?: number }) {
  if (mic.state === "asking") return <span role="status" className="lbl">{MIC_HELP.asking}</span>;
  // Blocked or missing (DUB-35): Try again asks again, a red line says why. The picker is off only with nothing to pick (DUB-123).
  if (mic.state !== "allowed") return (
    <>
      <div className="row">
        <Select id={id} value={mic.device ?? ""} onChange={(v) => mic.choose(v || null)} disabled={!mic.devices.length} placeholder="Default microphone"
          options={mic.devices.length ? micOptions(mic.devices) : []} />
        <button type="button" className="btn" onClick={mic.retry}><Icon name="retry" />Try again</button>
      </div>
      <span role="alert" className="err" style={{ marginTop: 0 }}>{MIC_HELP[mic.state]}{mic.state === "blocked" && mic.port?.browser && ` ${ALLOW[mic.port.browser]}`}</span>
    </>
  );
  return (
    <>
      <Select id={id} value={mic.device ?? ""} onChange={(v) => mic.choose(v || null)} placeholder="Default microphone"
        options={micOptions(mic.devices)} />
      <Meter level={mic.level} label="Input level" segments={segments} />
      {/* Headphones without a microphone can still become the default one (DUB-132). */}
      {mic.silent && <span role="status" className="lbl">No sound from this microphone. {mic.devices.length > 1 ? "Pick another one, or check that it isn't muted." : "Is it muted?"}</span>}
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
