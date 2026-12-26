// RelayWatch over a plain WebSocket: the relay answers "ping" with "pong".
import type { RelayState, RelayWatch } from "../../ports";
import { keepAlive } from "../keepAlive";

const BACKOFF_S = [1, 2, 4, 8, 15];

export function browserRelayWatch(): RelayWatch {
  return {
    watch(url, on) {
      let ws: WebSocket | null = null;
      let retry: ReturnType<typeof setTimeout> | undefined;
      let attempt = 0;
      let stopped = false;
      let last: RelayState | null = null;
      const say = (s: RelayState) => { if (s !== last) { last = s; on(s); } };

      const alive = keepAlive(() => ws?.send("ping"), () => drop());
      const drop = () => {
        alive.stop();
        if (ws) { ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; ws.close(); ws = null; }
        if (stopped) return;
        say("offline");
        retry = setTimeout(connect, BACKOFF_S[Math.min(attempt++, BACKOFF_S.length - 1)] * 1000);
      };
      function connect() {
        try { ws = new WebSocket(url); } catch { drop(); return; }
        ws.onopen = () => {
          alive.heard();
          ws?.send("ping");
        };
        ws.onmessage = () => { alive.heard(); attempt = 0; say("online"); };
        ws.onclose = drop;
        ws.onerror = drop;
      }

      say("connecting");
      connect();
      return () => {
        stopped = true;
        clearTimeout(retry);
        drop();
      };
    },
  };
}
