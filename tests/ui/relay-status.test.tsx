// Jakub: the app should ping the relay from launch, so the sidebar says
// Connected before anyone makes a lobby.
import { act, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browserRelayWatch } from "../../client/ui/src/adapters/browser/relay";
import { browser, desktop, JAKUB } from "./fakes/platform";

class FakeSocket {
  static all: FakeSocket[] = [];
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) { FakeSocket.all.push(this); }
  send(t: string) { this.sent.push(t); }
  close() { this.closed = true; this.onclose?.(); }
}

describe("relay status from launch", () => {
  beforeEach(() => { FakeSocket.all = []; vi.useFakeTimers(); Object.assign(globalThis, { WebSocket: FakeSocket }); });
  afterEach(() => vi.useRealTimers());

  it("pings every 10 s and is online while pongs come back", () => {
    const states: string[] = [];
    const stop = browserRelayWatch().watch("ws://relay.test", (s) => states.push(s));
    const ws = FakeSocket.all[0];
    expect(ws.url).toBe("ws://relay.test");
    expect(states).toEqual(["connecting"]);
    ws.onopen?.();
    expect(ws.sent).toEqual(["ping"]);
    ws.onmessage?.({ data: "pong" });
    expect(states.at(-1)).toBe("online");
    vi.advanceTimersByTime(10_000);
    expect(ws.sent).toEqual(["ping", "ping"]);
    stop();
    expect(ws.closed).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all.length).toBe(1);
  });

  it("goes offline after 30 s of silence or a drop, and retries with backoff", () => {
    const states: string[] = [];
    browserRelayWatch().watch("ws://relay.test", (s) => states.push(s));
    FakeSocket.all[0].onopen?.();
    FakeSocket.all[0].onmessage?.({ data: "pong" });
    vi.advanceTimersByTime(31_000);
    expect(states.at(-1)).toBe("offline");
    expect(FakeSocket.all[0].closed).toBe(true);
    vi.advanceTimersByTime(1_000);
    expect(FakeSocket.all.length).toBe(2);
    FakeSocket.all[1].onclose?.();
    vi.advanceTimersByTime(1_999);
    expect(FakeSocket.all.length).toBe(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all.length).toBe(3);
  });
});

describe("the sidebar shows the relay status with no lobby", () => {
  it("desktop: watches the profile's relay and shows Connected", async () => {
    vi.useRealTimers();
    const d = desktop(JAKUB);
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Projects" });
    await waitFor(() => expect(d.relay.watching).toEqual([JAKUB.relayUrl]));
    act(() => d.relay.on?.("connecting"));
    expect(screen.getByText("Connecting")).toBeTruthy();
    act(() => d.relay.on?.("online"));
    expect(screen.getByText("Connected")).toBeTruthy();
    act(() => d.relay.on?.("offline"));
    expect(screen.getByText("Offline")).toBeTruthy();
  });

  it("browser: watches the web client's relay and shows Connected", async () => {
    vi.useRealTimers();
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await screen.findByRole("button", { name: "Join party" });
    expect(b.relay.watching).toEqual(["ws://party.test/relay"]);
    act(() => b.relay.on?.("online"));
    expect(screen.getByText("Connected")).toBeTruthy();
  });
});
