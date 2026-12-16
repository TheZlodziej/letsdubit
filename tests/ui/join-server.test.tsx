// DUB-24: a desktop player says which server the party is on.
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { JAKUB, browser, desktopJoiner } from "./fakes/platform";

async function openJoin(d: ReturnType<typeof desktopJoiner>) {
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("link", { name: "Join a party" }));
  return await screen.findByLabelText("Party server") as HTMLInputElement;
}

describe("Join a party on any server (DUB-24)", () => {
  it("fills the server you joined through last", async () => {
    const field = await openJoin(desktopJoiner({ saved: "ws://192.168.1.134:7777", profile: JAKUB, online: "wss://relay.example.net" }));
    expect(field.value).toBe("ws://192.168.1.134:7777");
  });

  it("else the relay you host online with, else the build's default", async () => {
    expect((await openJoin(desktopJoiner({ profile: JAKUB, online: "wss://relay.example.net" }))).value).toBe(JAKUB.relayUrl);
  });

  it("uses the build's default when there is nothing else", async () => {
    const field = await openJoin(desktopJoiner({ online: "wss://relay.example.net" }));
    await waitFor(() => expect(field.value).toBe("wss://relay.example.net"));
  });

  it("a bad address says why and keeps Join party off", async () => {
    const field = await openJoin(desktopJoiner());
    fireEvent.change(screen.getByLabelText("Lobby code"), { target: { value: "KXR-428" } });
    fireEvent.change(field, { target: { value: "http://192.168.1.134:7777" } });
    expect(screen.getByText("Use an address that starts with ws:// or wss://")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: "ws://2001:db8::7:7777" } });
    expect(screen.getByText("Put an IPv6 address in square brackets, like ws://[2001:db8::7]:7777")).toBeTruthy();
  });

  it("Use online fills the default relay, and is not offered without one", async () => {
    const field = await openJoin(desktopJoiner({ saved: "ws://192.168.1.134:7777", online: "wss://relay.example.net" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use online" }));
    expect(field.value).toBe("wss://relay.example.net");
  });

  it("no Use online without a default relay", async () => {
    await openJoin(desktopJoiner({ saved: "ws://192.168.1.134:7777" }));
    expect(screen.queryByRole("button", { name: "Use online" })).toBeNull();
  });

  it("joins through the server and remembers it", async () => {
    const d = desktopJoiner();
    const field = await openJoin(d);
    fireEvent.change(field, { target: { value: "ws://[2001:db8::7]:7777" } });
    fireEvent.change(screen.getByLabelText("Lobby code"), { target: { value: "kxr428" } });
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    expect(d.player.joins).toEqual([{ code: "KXR-428", name: "Jakub", server: "ws://[2001:db8::7]:7777" }]);
    expect(d.joinServer.saved).toEqual(["ws://[2001:db8::7]:7777"]);
  });

  it("says when the party server can't be reached", async () => {
    const d = desktopJoiner({ saved: "ws://192.168.1.134:7777" });
    await openJoin(d);
    fireEvent.change(screen.getByLabelText("Lobby code"), { target: { value: "KXR-428" } });
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    act(() => d.player.emit({ status: "unreachable" }));
    expect(screen.getByText("Can't reach the party server. Check its address.")).toBeTruthy();
  });

  it("the browser player has no Party server field: its page knows the relay", async () => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await screen.findByRole("button", { name: "Join party" });
    expect(screen.queryByLabelText("Party server")).toBeNull();
  });
});
