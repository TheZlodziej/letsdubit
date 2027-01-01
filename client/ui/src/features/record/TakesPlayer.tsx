// All your takes in a row, opened from Progress (DUB-209). Jakub, 1 Jan: "after you finish recording it would be nice to
// see all of your takes in a row".
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Empty } from "../../components/Empty";
import { Icon } from "../../components/Icon";
import { useEscape } from "../../components/useEscape";
import { PlayerButtons, PlayerSeek, SKIP_S } from "../../components/VideoPlayer";
import { VolumeControl } from "../../components/VolumeControl";
import { BigButton, IconButton, PhoneScreen } from "../../components/phone/PhoneScreen";
import { Scroll } from "../../components/phone/Scroll";
import { clock } from "../editor/script";
import { t } from "../../language";
import { PARTS, type Part } from "./hearing";
import { progressTotal, type ProgressRow } from "../session/ProgressTable";
import { usePartyLines, type PartySource } from "./usePartyLines";
import { useTakesRow, type RowSource, type TakesRow } from "./useTakesRow";

/** Plays your takes, or everyone's for a host with no lines; off until one is saved. Bright once you have nothing left to
 *  record (Jakub, 1 Jan: "When you record all the lines the primary should be preview and not record your lines anymore"). */
export function PlayTakes({ rows, everyone = false, onPlay }: { rows: ProgressRow[]; everyone?: boolean; onPlay: () => void }) {
  const [saved, of] = progressTotal(rows);
  const name = everyone ? t("progress.play_everyones") : t("progress.play_takes");
  return <button type="button" className={everyone || saved >= of ? "btn pri play-takes" : "btn play-takes"} title={name} disabled={saved === 0} onClick={onPlay}><Icon name="play" /><span className="btn-t">{name}</span></button>;
}

interface View { phone?: boolean; /** Not only yours. */ everyone?: boolean; onClose: () => void }

/** A player's own, from their clips. */
export function PartyTakesPlayer({ source, ...view }: View & { source: PartySource }) {
  const lines = usePartyLines(source);
  return lines && <TakesPlayer source={{ project: lines.project.id, projects: lines.projects, takes: source.takes, clips: lines.clip }} {...view} />;
}

export function TakesPlayer({ source, phone, everyone = false, onClose }: View & { source: RowSource }) {
  const takes = useTakesRow(source);
  return phone ? <PhoneTakes takes={takes} onClose={onClose} /> : <WideTakes takes={takes} everyone={everyone} onClose={onClose} />;
}

const place = ({ row, now }: TakesRow) => (row?.length ? `${now + 1} / ${row.length}` : "");
/** Kept before this page was loaded: the host has them, their sound isn't here. */
const none = ({ row }: TakesRow) => row?.length === 0 && <Empty>{t("progress.takes_not_here")}</Empty>;

function WideTakes({ takes, everyone, onClose }: { takes: TakesRow; everyone: boolean; onClose: () => void }) {
  const { part, at, long, playing, wrong, toggle, seek, previous, next, volume } = takes;
  const box = useRef<HTMLDivElement>(null);
  // So the keys work at once.
  useLayoutEffect(() => box.current?.focus(), []);
  useEscape(onClose);
  const keys = (e: KeyboardEvent) => {
    const on = e.target as HTMLElement;
    if (e.key === " " && on.tagName !== "BUTTON") toggle();
    else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !on.hasAttribute("data-volume")) seek(at + (e.key === "ArrowLeft" ? -SKIP_S : SKIP_S) * 1000);
    else return;
    e.preventDefault();
  };
  const on = !!part && !wrong;
  return (
    <div className="overlay">
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="takes-h" className="dialog watch" tabIndex={-1} onKeyDown={keys}>
        <div className="watch-h tight">
          <Icon name="mic" size={20} />
          <h2 id="takes-h" className="dialog-h">{everyone ? t("progress.everyones_takes") : t("progress.your_takes")}</h2>
          <span className="mono">{place(takes)}</span>
          <button type="button" className="tp" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="player">
          <Stage takes={takes} words />
          <div className="stage-bar tight">
            <PlayerButtons on={on} playing={playing && on} toggle={toggle} list={{ previous, next, names: [t("progress.previous_line"), t("record.next")] }} />
            <PlayerSeek on={on} at={at / 1000} long={long / 1000} seek={(s) => seek(s * 1000)} />
            <VolumeControl {...volume} />
          </div>
        </div>
      </div>
    </div>
  );
}

function PhoneTakes({ takes, onClose }: { takes: TakesRow; onClose: () => void }) {
  const { row, now, part, at, long, playing, wrong, toggle, seek, jump, previous, next, who } = takes;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = list.current?.closest<HTMLElement>(".ph-scroll"), on = list.current?.querySelector<HTMLElement>("[aria-current]");
    if (box && on) box.scrollTop = on.offsetTop - box.offsetTop - (box.clientHeight - on.offsetHeight) / 2;
  }, [now, row]);
  const on = !!part && !wrong;
  return (
    <PhoneScreen className="ph-result ph-takes" title={t("progress.your_takes")} back={{ name: t("common.back"), go: onClose }}
      dock={<>
        <IconButton name={t("progress.previous_line")} icon="prev" disabled={!previous} onClick={previous} />
        <BigButton name={playing && on ? t("common.pause") : t("common.play")} icon={playing && on ? "pause" : "play"} disabled={!on} onClick={toggle} />
        <IconButton name={t("record.next")} icon="next" disabled={!next} onClick={next} />
      </>}>
      <div className="player">
        <Stage takes={takes} />
        <div className="stage-bar"><PlayerSeek on={on} at={at / 1000} long={long / 1000} seek={(s) => seek(s * 1000)} /></div>
      </div>
      <Scroll className="ph-list" role="group" aria-label={t("record.your_lines")}>
        <div ref={list}>
          {row?.map((p, i) => (
            <button key={p.line.id} type="button" className="ph-line" aria-current={i === now ? "step" : undefined} style={{ "--who": who(p)?.colour ?? "var(--muted)" } as CSSProperties} onClick={() => jump(i)}>
              <span className="grow">
                <span className="ph-line-top"><span className="mono">{clock(p.line.startMs)}</span><span className="b who">{who(p)?.name}</span></span>
                <span className="ph-line-text cut">{p.line.text}</span>
              </span>
            </button>
          ))}
        </div>
      </Scroll>
    </PhoneScreen>
  );
}

/** The video, with whose line it is; on a phone the words are in the list under it. */
function Stage({ takes, words }: { takes: TakesRow; words?: boolean }) {
  const { part, who, wrong, toggle } = takes;
  const speaker = part && who(part);
  return (
    <div className="stage takes-stage" onClick={toggle}>
      {wrong ? <p role="alert">{wrong}</p> : none(takes)}
      {takes.decks.map((d, k) => <DeckMedia key={k} takes={takes} {...d} on={d.on && !wrong} />)}
      {!wrong && speaker && <span className="rec-who" style={{ "--accent": speaker.colour } as CSSProperties}><span aria-hidden="true" className="rec-who-dot" />{speaker.name}</span>}
      {!wrong && words && part && <span className="stage-subs"><span className="stage-sub">{part.line.text}</span></span>}
    </div>
  );
}

/** One line's video, take and sounds. */
function DeckMedia({ takes, deck, on, part, src }: { takes: TakesRow } & TakesRow["decks"][number]) {
  const [sounds, setSounds] = useState<{ line: string; take: string | null; partsMs: number; parts: Record<Part, string> | null; wrong: string } | null>(null);
  const load = useRef(takes.load);
  load.current = takes.load;
  useEffect(() => {
    if (!part) return;
    let live = true, parts: Record<Part, string> | null = null;
    void load.current(part).then((s) => {
      parts = s.parts;
      if (live) setSounds({ line: part.line.id, ...s });
      else if (parts) Object.values(parts).forEach((u) => URL.revokeObjectURL(u));
    });
    return () => { live = false; setSounds(null); if (parts) Object.values(parts).forEach((u) => URL.revokeObjectURL(u)); };
  }, [part]);
  // Told only once the elements have them.
  useLayoutEffect(() => { Object.assign(deck, { line: sounds?.line ?? null, wrong: sounds?.wrong ?? "", partsMs: sounds?.parts ? sounds.partsMs : null }); }, [deck, sounds]);
  return (
    <>
      <video ref={(el) => { deck.video = el; }} src={src ?? undefined} preload="auto" playsInline data-on={on || undefined} aria-hidden={!on} aria-label={t("common.dubbed_video")} onTimeUpdate={on ? takes.step : undefined} />
      <audio ref={(el) => { deck.take = el; }} data-take src={sounds?.take ?? undefined} preload="auto" />
      {PARTS.map((p) => <audio key={p} ref={(el) => { deck.parts[p] = el; }} data-part={p} src={sounds?.parts?.[p]} preload="auto" />)}
    </>
  );
}
