// DUB-159, Jakub, 26 Dec: "local screen also needs the ip address (web app)", with a picture of a browser player's lobby
// that had an empty space where an online party shows its code.
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { appUrl, othersAddress } from "../../client/ui/src/features/local-server/address";
import { browser, desktopJoiner, playDesktop } from "./fakes/platform";
import { card, hostParty, openPlay } from "./fakes/play";

afterEach(cleanup);

const IN = { status: "joined" as const, name: "Ola", me: 1, hostName: "Jakub", people: [] };
const party = () => within(screen.getByRole("complementary", { name: "Party" }));
const shown = () => document.querySelector(".party-address")?.textContent ?? "";

async function web(localServer: string | undefined, code: string) {
  const b = browser(code || undefined, "Ola");
  render(<App platform={{ ...b.platform, localServer }} />);
  const join = await screen.findByRole("button", { name: "Join party" }) as HTMLButtonElement;
  await waitFor(() => expect(join.disabled).toBe(false));
  fireEvent.click(join);
  await waitFor(() => expect(b.player.joins).toHaveLength(1));
  act(() => b.player.emit({ ...IN, code }));
  await screen.findByRole("button", { name: "Leave party" });
  return b;
}

describe("A Local party's address in a player's lobby", () => {
  it("is there in the web app, and both ways to copy it give the server's, for the app's players", async () => {
    const b = await web("wss://192.168.1.20:6767", "");
    expect(shown()).toBe("192.168.1.20:6767");
    fireEvent.click(party().getByRole("button", { name: "Copy address" }));
    await waitFor(() => expect(b.clipboard.text).toBe("192.168.1.20:6767"));
    expect(await screen.findByText("Address copied.")).toBeTruthy();
    b.clipboard.text = "";
    fireEvent.click(party().getByRole("button", { name: "192.168.1.20:6767, click to copy" }));
    await waitFor(() => expect(b.clipboard.text).toBe("192.168.1.20:6767"));
    // Once the party is over there is nothing to join.
    act(() => b.player.emit({ status: "ended", ended: "lobby_closed" }));
    expect(party().queryByRole("button", { name: "Copy address" })).toBeNull();
    expect(shown()).toBe("192.168.1.20:6767");
  });

  // Jakub, 26 Dec: "The copy should copy server address not website address because app players (we prioritize) need the
  // server link" (DUB-163, instead of DUB-161's https://), and "just the server address (without wss - wss is automatically added)" (DUB-164).
  it("can be copied in the app too, as the host's", async () => {
    const d = desktopJoiner({ saved: "ws://192.168.1.20:6767" });
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit({ ...IN, code: "" }));
    fireEvent.click(await screen.findByRole("link", { name: "Lobby" }));
    expect(shown()).toBe("192.168.1.20:6767");
    fireEvent.click(party().getByRole("button", { name: "Copy address" }));
    await waitFor(() => expect(d.clipboard.text).toBe("192.168.1.20:6767"));
  });

  it("is never one that only this computer can use", () => {
    for (const own of ["wss://localhost:6767", "ws://127.0.0.1:6767", "ws://[::1]:6767"]) expect(othersAddress(own)).toBeNull();
    expect(othersAddress("ws://localhost-pc:6767")).toBe("localhost-pc:6767");
  });

  it("stays whole when the plain one would join another server", () => {
    for (const whole of ["wss://dub.example.net", "wss://dub.example.net:8443", "ws://dub.example.net", "ws://192.168.1.20:80/relay"]) expect(othersAddress(whole)).toBe(whole);
  });

  it("joins the same server when it is pasted into the app's Join a party", async () => {
    for (const joined of ["ws://192.168.1.20:6767", "ws://192.168.1.20:7001", "ws://[fd00::20]:6767", "ws://jakub-pc:6767"]) {
      const copied = othersAddress(appUrl(joined.replace("ws:", "wss:")))!;
      expect([copied, othersAddress(joined)]).toEqual([joined.slice(5), joined.slice(5)]);
      const d = playDesktop();
      render(<App platform={d.platform} />);
      await openPlay();
      const join = card("Join a party");
      fireEvent.click(join.getByRole("radio", { name: "Local" }));
      fireEvent.change(join.getByLabelText("Server address"), { target: { value: copied } });
      fireEvent.click(join.getByRole("button", { name: "Join party" }));
      expect(d.player.joins).toEqual([{ code: "", name: "Jakub", server: joined }]);
      cleanup();
    }
  });

  it("copied from the host's lobby is the same", async () => {
    const d = playDesktop({ choice: "local" });
    await d.server.start(6767, true);
    render(<App platform={d.platform} />);
    const panel = within(await hostParty(d.host, { status: "open", code: "", joinLink: null, players: [] }));
    expect(shown()).toBe("192.168.1.20:6767");
    fireEvent.click(panel.getByRole("button", { name: "Copy address" }));
    await waitFor(() => expect(d.clipboard.text).toBe("192.168.1.20:6767"));
    // The link for browsers stays the website's.
    fireEvent.click(panel.getByRole("button", { name: "Copy browser link" }));
    await waitFor(() => expect(d.clipboard.text).toBe("https://192.168.1.20:6767/j/local"));
  });

  it("isn't there in an online party, which keeps its code and gets no button", async () => {
    await web(undefined, "KXR-428");
    expect(document.querySelector(".party-code")!.textContent).toBe("KXR-428");
    expect(document.querySelector(".party-address")).toBeNull();
    expect(party().queryByRole("button", { name: /copy/i })).toBeNull();
  });
});
