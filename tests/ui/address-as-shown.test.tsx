// DUB-116: a local lobby shows 192.168.1.20:6767, and Join a party > Local refused exactly that. The app asked for
// ws://, and the website turned it into 192.168.1.20767 : 6 (the simplicity test, 24 Dec, 3 of 3 testers).
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { sharedAddress } from "../../client/ui/src/features/local-server/address";
import { MemoryJoinServer, browser, playDesktop } from "./fakes/platform";
import { card, openPlay } from "./fakes/play";

const lobbyShows = (here: string, port = 6767) => sharedAddress({ here, port });

/** Types key by key where the cursor is, over what is selected, as a keyboard does. */
function keys(text: string) {
  for (const key of text) {
    const input = document.activeElement as HTMLInputElement;
    const at = input.selectionStart!;
    const value = input.value.slice(0, at) + key + input.value.slice(input.selectionEnd!);
    fireEvent.change(input, { target: { value } });
    if (document.activeElement === input) input.setSelectionRange(at + 1, at + 1);
  }
}

describe("the app", () => {
  async function local() {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    const join = card("Join a party");
    fireEvent.click(join.getByRole("radio", { name: "Local" }));
    return { d, join, field: join.getByLabelText("Server address") as HTMLInputElement };
  }

  it.each([
    [lobbyShows("192.168.1.20"), "ws://192.168.1.20:6767"],
    [lobbyShows("192.168.1.20", 7001), "ws://192.168.1.20:7001"],
    [lobbyShows("[fd00::20]"), "ws://[fd00::20]:6767"],
    ["jakub-pc:6767", "ws://jakub-pc:6767"],
    ["192.168.1.20:6767/j/local", "ws://192.168.1.20:6767"],
    ["192.168.1.20", "ws://192.168.1.20:6767"],
    ["wss://dub.example.net", "wss://dub.example.net"],
  ])("Local joins by %s", async (typed, server) => {
    const { d, join, field } = await local();
    fireEvent.change(field, { target: { value: typed } });
    fireEvent.click(join.getByRole("button", { name: "Join party" }));
    expect(d.player.joins).toEqual([{ code: "", name: "Jakub", server }]);
  });

  it("shows no error on the way while it is typed", async () => {
    const { field } = await local();
    field.focus();
    for (const key of lobbyShows("192.168.1.20")) {
      keys(key);
      expect(document.querySelectorAll(".footer-status .message")).toHaveLength(0);
    }
    expect(field.value).toBe("192.168.1.20:6767");
  });

  // DUB-164: Local is always encrypted.
  it.each([
    ["not_encrypted" as const, "This server has no encrypted connection. Ask the host to update the app."],
    [null, "Failed to reach this server. Check its address."],
  ])("a failed join says why (%s)", async (error, said) => {
    const { d, join, field } = await local();
    fireEvent.change(field, { target: { value: "192.168.1.20" } });
    fireEvent.click(join.getByRole("button", { name: "Join party" }));
    act(() => d.player.emit({ status: "unreachable", error }));
    expect(await screen.findByText(said)).toBeTruthy();
  });

  it("Online's Server still asks for ws:// or wss://", async () => {
    render(<App platform={playDesktop().platform} />);
    await openPlay();
    fireEvent.change(card("Join a party").getByLabelText("Server"), { target: { value: "192.168.1.20:6767" } });
    expect(await screen.findByText("Use an address that starts with ws:// or wss://.")).toBeTruthy();
  });
});

describe("the website", () => {
  async function local() {
    const b = browser(undefined, "Ola");
    render(<App platform={{ ...b.platform, page: { protocol: "https:", hostname: "play.letsdubit.pl", port: "" }, joinServer: new MemoryJoinServer(null) }} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Local" }));
    const host = screen.getByLabelText("Server address") as HTMLInputElement;
    const port = screen.getByLabelText("Port") as HTMLInputElement;
    host.focus();
    host.select();
    return { b, host, port };
  }

  it.each([
    ["192.168.1.20:6767", "192.168.1.20", "6767"],
    ["192.168.1.20:7001", "192.168.1.20", "7001"],
    ["https://192.168.1.20:7001", "192.168.1.20", "7001"],
    ["[fd00::20]:7001", "[fd00::20]", "7001"],
    ["[fd00:20::1]:7001", "[fd00:20::1]", "7001"],
  ])("%s typed key by key fills the address and the port", async (typed, host, port) => {
    const f = await local();
    keys(typed);
    expect([f.host.value, f.port.value]).toEqual([host, port]);
    const join = screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement;
    await waitFor(() => expect(join.disabled).toBe(false));
    fireEvent.click(join);
    expect(f.b.player.joins).toEqual([{ code: "", name: "Ola", server: `wss://${host}:${port}` }]);
  });

  it("pasted whole, it fills both and the cursor stays", async () => {
    const f = await local();
    fireEvent.change(f.host, { target: { value: lobbyShows("192.168.1.20", 7001) } });
    expect([f.host.value, f.port.value]).toEqual(["192.168.1.20", "7001"]);
    expect(document.activeElement).toBe(f.host);
  });
});
