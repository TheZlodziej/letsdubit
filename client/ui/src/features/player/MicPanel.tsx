import type { Browser } from "../../ports";
import type { Mic } from "./useMic";
import { micOptions } from "./micOptions";
import { Meter } from "../../components/Meter";
import { TestMic } from "./TestMic";
import { Select } from "../../components/Select";
import { Icon } from "../../components/Icon";
import { t } from "../../language";

const MIC_HELP: Record<Exclude<Mic["state"], "allowed">, string> = {
  asking: "mic.asking",
  blocked: "mic.blocked",
  missing: "mic.missing",
  unsupported: "mic.unsupported",
};

/** How to allow a blocked microphone, as each browser has it (DUB-129). Safari asks again on Try again, unless the
 *  website's own setting says Deny; Firefox asks once the block is removed. */
export const MIC_STEPS: Record<Browser, string> = { safari: "mic.safari", firefox: "mic.firefox", other: "mic.other" };

/** The microphones to pick from; while the browser asks it says so, and is off. */
function PickMic({ mic, id, label }: { mic: Mic; id?: string; label?: string }) {
  const asking = mic.state === "asking";
  return (
    <>
      {asking && <span role="status" className="sr">{t(MIC_HELP.asking)}</span>}
      <Select id={id} label={label} value={asking ? "" : mic.device ?? ""} onChange={(v) => mic.choose(v || null)} disabled={asking}
        placeholder={t(asking ? MIC_HELP.asking : "common.default_microphone")} options={asking ? [] : micOptions(mic.devices)} />
    </>
  );
}

/** The device, its level, Test mic and Hear myself. */
export function MicPicker({ mic, id, segments = 20 }: { mic: Mic; id: string; /** Of the level; more where it's wide. */ segments?: number }) {
  // Blocked or missing (DUB-35): Try again asks again, a red line says why. The picker is off only with nothing to pick (DUB-123).
  if (mic.state !== "allowed" && mic.state !== "asking") return (
    <>
      <div className="row">
        <Select id={id} value={mic.device ?? ""} onChange={(v) => mic.choose(v || null)} disabled={!mic.devices.length} placeholder={t("common.default_microphone")}
          options={mic.devices.length ? micOptions(mic.devices) : []} />
        <button type="button" className="btn" onClick={mic.retry}><Icon name="retry" />{t("common.try_again")}</button>
      </div>
      <span role="alert" className="err" style={{ marginTop: 0 }}>{t(MIC_HELP[mic.state])}{mic.state === "blocked" && mic.port?.browser && ` ${t(MIC_STEPS[mic.port.browser])}`}</span>
    </>
  );
  // All of it is there while the browser asks, so nothing below moves once it's allowed (DUB-221).
  const asking = mic.state === "asking";
  return (
    <>
      <PickMic mic={mic} id={id} />
      <Meter level={asking ? 0 : mic.level} label={t("mic.level")} segments={segments} />
      {mic.port && <TestMic port={mic.port} disabled={asking} onSilent={mic.hush} />}
    </>
  );
}

/** Microphone with its label above (Join a party, the lobbies, setup). No Allowed label (DUB-35). */
export function MicField({ mic }: { mic: Mic }) {
  return (
    <div>
      <label className="ilb" htmlFor="mic">{t("common.microphone")}</label>
      <div className="mic"><MicPicker mic={mic} id="mic" /></div>
    </div>
  );
}

/** The microphone in a phone's lobby (DUB-197): its level beside its name, and Hear myself next to Test mic (Jakub, 27 Dec:
 *  "hear myself is microphone testing feature"). */
export function PhoneMic({ mic }: { mic: Mic }) {
  const asking = mic.state === "asking";
  if (mic.state !== "allowed" && !asking) return <><h2 className="ph-label">{t("common.microphone")}</h2><div className="mic"><MicPicker mic={mic} id="mic" /></div></>;
  return (
    <>
      <div className="ph-row"><span className="grow">{t("common.microphone")}</span><Meter level={asking ? 0 : mic.level} label={t("mic.level")} segments={10} /></div>
      <PickMic mic={mic} label={t("common.microphone")} />
      {mic.port && <TestMic port={mic.port} oneButton disabled={asking} onSilent={mic.hush} />}
    </>
  );
}
