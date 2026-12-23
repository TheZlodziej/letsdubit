import type { SelectOption } from "../../components/Select";
import type { MicDevice } from "../../ports";

/** The microphones to pick from, the default one first: its value is "", no pick (DUB-98). */
export function micOptions(devices: MicDevice[]): SelectOption[] {
  return [{ value: "", label: "Default microphone" }, ...devices.map((d) => ({ value: d.id, label: d.label || "Microphone" }))];
}
