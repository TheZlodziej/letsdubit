// P3 Record for a player in a party (DUB-12): their lines, each from its clip; kept takes go to the host.
import { useCallback, type RefObject } from "react";
import { PhoneScreen } from "../../components/phone/PhoneScreen";
import { Empty } from "../../components/Empty";
import type { BeepPort, MicPort, PlayerView } from "../../ports";
import { RecordScreen, type Look } from "./RecordScreen";
import type { OnMic } from "../player/useMicPick";
import type { PageLink } from "../join/partyLink";
import type { Going } from "./useRecord";
import { usePartyLines, type PartySource } from "./usePartyLines";
import { isLive } from "../player/usePlayer";
import { lostText, onRecord } from "../notifications/partyNotes";
import type { Message } from "../../components/StatusBar";
import { t } from "../../language";

/** What Record says about the party (DUB-220): a lost connection, and takes that the host can't save. */
function partyMessages(v: PlayerView, phone: boolean, pick: (line: string) => void): (Message | false)[] {
  const host = v.hostName ?? t("common.the_host_first");
  return !isLive(v.status) ? [] : [
    v.status === "reconnecting" ? { kind: "back", text: t(phone ? "record.offline_phone" : "record.offline") }
      : v.hostAway && { kind: "lost", text: t("record.host_away", { host }) },
    ...(v.lost ?? []).map((line, i): Message => ({ kind: "err", text: lostText(v, i), action: { label: t("record.open_line"), icon: "forward", run: () => pick(line) } })),
    !!v.hostDiskFull && !v.lost?.length && { kind: "err", text: t("notes.host_disk_full", { host }) },
  ];
}

interface Props extends PartySource {
  view?: PlayerView;
  /** The line to open on, from a notification about it (DUB-220). */
  open?: string | null;
  onOpened?: () => void;
  mic: MicPort;
  beep?: BeepPort;
  deviceId: string | null;
  onDone: () => void;
  deviceName?: string | null;
  onMic?: OnMic;
  link?: PageLink;
  /** On a phone (DUB-197). */
  phone?: boolean;
  /** Draws what is around it, for a phone or a wide window: Record stays as it is when that changes (DUB-213). */
  look?: Look;
  going?: RefObject<Going | null>;
  /** What was being said when Record closed is kept (DUB-219). */
  onLastKept?: () => void;
}

export function PartyRecord({ view, open, onOpened, player, roles, kept, takes, code, mic, beep, deviceId, deviceName, onMic, link, onDone, phone = false, look = (_, view) => view, going, onLastKept }: Props) {
  const parts = usePartyLines({ player, roles, kept, takes, code });
  const onAtRecord = useCallback((on: boolean, said?: boolean) => { player.setAtRecord?.(on); if (said) onLastKept?.(); }, [player, onLastKept]);
  const onTaking = useCallback((on: boolean) => player.setTaking?.(on), [player]);
  if (!parts) return look(phone, null);
  if (!parts.any) {
    const none = <main className="main"><Empty>{t("record.no_clips")}</Empty></main>;
    return look(phone, phone ? <PhoneScreen title={t("nav.record")} back={{ name: t("common.back"), go: onDone }}>{none}</PhoneScreen> : none);
  }
  const says = view && { messages: (small: boolean, pick: (line: string) => void) => partyMessages(view, small, pick), keys: onRecord(view) };
  return <RecordScreen says={says} open={open} onOpened={onOpened} party phone={phone} look={look} going={going} onAtRecord={onAtRecord} onTaking={onTaking} project={parts.project} projects={parts.projects} takes={takes} mic={mic} beep={beep} deviceId={deviceId} deviceName={deviceName} link={link}
    clips={parts.clip} onMic={onMic} onDone={onDone} />;
}
