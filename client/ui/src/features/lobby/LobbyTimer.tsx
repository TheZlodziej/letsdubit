import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { Tip } from "../../components/Tip";
import { length } from "../projects/format";
import { warned } from "./closing";
import { t } from "../../language";

/** The time left until a lobby where no game starts closes (Jakub, 27 Dec). `text` says so, on hover or a tap. */
export function LobbyTimer({ closesAt, text }: { closesAt: number | null | undefined; text: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!closesAt) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [closesAt]);
  if (!closesAt) return null;
  const left = Math.max(0, Math.ceil((closesAt - now) / 1000));
  const time = length(left * 1000);
  return (
    <Tip className="lobby-timer" label={t("lobby.timer", { time })} text={text}>
      <span className="lobby-timer-in" data-soon={left === 0 || warned({ closesIn: left }) > 0 || undefined}><Icon name="time" size={16} />{time}</span>
    </Tip>
  );
}
