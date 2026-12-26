// DUB-194, Jakub, 26 Dec: "when I was idle in the lobby some people were occasionally disconnecting and connecting".
// They were on the website, in a hidden tab: Chrome runs a hidden tab's intervals, and timers that start each other, once
// a minute, so their pings came too late for the relay, which drops who is silent for 30 s.
import { browserRelayWatch } from "../../client/ui/src/adapters/browser/relay";
import { wasmPlayer, type MakeCore } from "../../client/ui/src/adapters/wasm";

const RELAY_LIMIT_MS = 30_000;
const MINUTE = 60_000;
/** Chrome slows a timer from the fifth that starts the next one. */
const CHAIN = 5;

/** Answers every ping, a moment later, as the relay does. */
class Relay {
  static all: Relay[] = [];
  pings: number[] = [];
  closed = false;
  binaryType = "";
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { Relay.all.push(this); later(() => this.onopen?.()); }
  send(t: unknown) {
    if (t !== "ping") return;
    this.pings.push(Date.now());
    later(() => this.onmessage?.({ data: "pong" }));
  }
  close() { this.closed = true; }
}

let depth = 0;
/** The network isn't a timer: what it starts is a new chain. */
let later: (run: () => void) => void;

function hiddenTab() {
  const timeout = globalThis.setTimeout, interval = globalThis.setInterval;
  const run = (f: () => void, at: number) => () => {
    const was = depth;
    depth = at;
    try { f(); } finally { depth = was; }
  };
  later = (f) => { timeout(run(f, 0), 50); };
  vi.stubGlobal("setTimeout", (f: () => void, ms = 0) => {
    const at = depth + 1;
    return timeout(run(f, at), at >= CHAIN ? Math.max(ms, MINUTE) : ms);
  });
  vi.stubGlobal("setInterval", (f: () => void, ms = 0) => interval(run(f, CHAIN), Math.max(ms, MINUTE)));
}

const core = (() => ({
  join: () => JSON.stringify([{ connect: "ws://relay.test" }]),
  connected: () => "[]",
  connectionLost: () => "[]",
  view: () => JSON.stringify({ status: "joined" }),
})) as unknown as MakeCore;

describe("a player's tab in the background", () => {
  beforeEach(() => { Relay.all = []; depth = 0; vi.useFakeTimers(); hiddenTab(); vi.stubGlobal("WebSocket", Relay); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it.each([
    ["the party", () => void wasmPlayer(core, "ws://relay.test").join("KXR428", "Ola")],
    ["the server's status", () => void browserRelayWatch().watch("ws://relay.test", () => {})],
  ])("pings in time for %s", (_, open) => {
    const from = Date.now();
    open();
    vi.advanceTimersByTime(10 * MINUTE);
    expect(Relay.all).toHaveLength(1);
    expect(Relay.all[0].closed).toBe(false);
    const heard = [from, ...Relay.all[0].pings, Date.now()];
    expect(Math.max(...heard.slice(1).map((at, i) => at - heard[i]))).toBeLessThan(RELAY_LIMIT_MS);
  });
});
