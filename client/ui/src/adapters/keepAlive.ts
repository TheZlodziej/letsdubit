// Keeps a WebSocket to the relay alive: says "ping" and hears "pong", and gives up on a relay that is silent.
const PING_MS = 10_000;
const SILENT_MS = 30_000;

/** `heard` is called on open and on every message, `stop` once the socket is given up. */
export function keepAlive(ping: () => void, lost: () => void) {
  let next: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  return {
    heard() {
      clearTimeout(silence);
      silence = setTimeout(lost, SILENT_MS);
      // What is heard starts the next ping, not an interval: in a hidden tab Chrome runs an interval, and timers that
      // start each other, once a minute, and the relay drops who is silent for 30 s (DUB-194).
      next ??= setTimeout(() => { next = undefined; ping(); }, PING_MS);
    },
    stop() {
      clearTimeout(silence);
      clearTimeout(next);
      next = undefined;
    },
  };
}
