// P3 Record for a player in a party (DUB-12): their lines, each from its clip; kept takes go to the host.
import { PhoneScreen } from "../../components/phone/PhoneScreen";
import { Empty } from "../../components/Empty";
import type { BeepPort, MicPort } from "../../ports";
import { RecordScreen } from "./RecordScreen";
import { usePartyLines, type PartySource } from "./usePartyLines";
import { t } from "../../language";

interface Props extends PartySource {
  mic: MicPort;
  beep?: BeepPort;
  deviceId: string | null;
  onDone: () => void;
  onMic?: (deviceId: string | null) => void;
  /** On a phone (DUB-197). */
  phone?: boolean;
}

export function PartyRecord({ player, roles, kept, takes, code, mic, beep, deviceId, onMic, onDone, phone }: Props) {
  const parts = usePartyLines({ player, roles, kept, takes, code });
  if (!parts) return null;
  if (!parts.any) {
    const none = <main className="main"><Empty>{t("record.no_clips")}</Empty></main>;
    return phone ? <PhoneScreen title={t("nav.record")} back={{ name: t("common.back"), go: onDone }}>{none}</PhoneScreen> : none;
  }
  return <RecordScreen party phone={phone} project={parts.project} projects={parts.projects} takes={takes} mic={mic} beep={beep} deviceId={deviceId}
    clips={parts.clip} onMic={onMic} onDone={onDone} />;
}
