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

/** The device, its level, Test mic and Hear myself. */
export function MicPicker({ mic, id, segments = 20 }: { mic: Mic; id: string; /** Of the level; more where it's wide. */ segments?: number }) {
  if (mic.state === "asking") return <span role="status" className="lbl">{t(MIC_HELP.asking)}</span>;
  // Blocked or missing (DUB-35): Try again asks again, a red line says why. The picker is off only with nothing to pick (DUB-123).
  if (mic.state !== "allowed") return (
    <>
      <div className="row">
        <Select id={id} value={mic.device ?? ""} onChange={(v) => mic.choose(v || null)} disabled={!mic.devices.length} placeholder={t("common.default_microphone")}
          options={mic.devices.length ? micOptions(mic.devices) : []} />
        <button type="button" className="btn" onClick={mic.retry}><Icon name="retry" />{t("common.try_again")}</button>
      </div>
      <span role="alert" className="err" style={{ marginTop: 0 }}>{t(MIC_HELP[mic.state])}{mic.state === "blocked" && mic.port?.browser && ` ${t(MIC_STEPS[mic.port.browser])}`}</span>
    </>
  );
  return (
    <>
      <Select id={id} value={mic.device ?? ""} onChange={(v) => mic.choose(v || null)} placeholder={t("common.default_microphone")}
        options={micOptions(mic.devices)} />
      <Meter level={mic.level} label={t("mic.level")} segments={segments} />
      {mic.port && <TestMic port={mic.port} />}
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
  if (mic.state !== "allowed") return <><h2 className="ph-label">{t("common.microphone")}</h2><div className="mic"><MicPicker mic={mic} id="mic" /></div></>;
  return (
    <>
      <div className="ph-row"><span className="grow">{t("common.microphone")}</span><Meter level={mic.level} label={t("mic.level")} segments={10} /></div>
      <Select label={t("common.microphone")} value={mic.device ?? ""} onChange={(v) => mic.choose(v || null)} placeholder={t("common.default_microphone")} options={micOptions(mic.devices)} />
      {mic.port && <TestMic port={mic.port} oneButton />}
    </>
  );
}
