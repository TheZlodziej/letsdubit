// DUB-192, Jakub, 26 Dec: "Online lobby and local lobbies dont work on local network, mac didnt ask me if it could go
// through firewall and online ... it says lobby with this code does not exist".
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { JAKUB, desktopJoiner, hostingDesktop } from "./fakes/platform";
import { card, hostParty, openPlay, openServerTab } from "./fakes/play";

const BLOCKED = "Your Mac's firewall blocks Let's dub it!, so other devices can't join. Allow it in System Settings > Network > Firewall > Options.";

describe("A Local party the Mac's firewall blocks", () => {
  it("says so in the lobby and on Local server, and stops once the app is allowed", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(6767, true);
    d.server.state = { ...d.server.state, blocked: true };
    render(<App platform={d.platform} />);
    await hostParty(d.host);
    expect(await screen.findByText(BLOCKED)).toBeTruthy();
    await openServerTab();
    expect(await screen.findByText(BLOCKED)).toBeTruthy();
    d.server.state = { ...d.server.state, blocked: false };
    await waitFor(() => expect(screen.queryByText(BLOCKED)).toBeNull(), { timeout: 3000 });
  });

  it("isn't said in an Online lobby", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.server.state = { ...d.server.state, blocked: true };
    render(<App platform={d.platform} />);
    await hostParty(d.host);
    expect(screen.queryByText(BLOCKED)).toBeNull();
  });
});

describe("Both sides use the same Online server", () => {
  const join = async (server: string | null) => {
    const d = desktopJoiner({ online: "wss://relay.example.net/relay" });
    render(<App platform={d.platform} />);
    await openPlay();
    const field = await card("Join a party").findByLabelText("Server") as HTMLInputElement;
    await waitFor(() => expect(field.value).toBe("wss://relay.example.net/relay"));
    if (server) fireEvent.change(field, { target: { value: server } });
    fireEvent.change(screen.getByLabelText("Lobby code"), { target: { value: "KXR-428" } });
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    return d;
  };

  it("joining on the build's own server doesn't keep it: the next build may have another", async () => {
    const d = await join(null);
    expect(d.player.joins[0].server).toBe("wss://relay.example.net/relay");
    expect(d.joinServer.current).toBe("");
  });

  it("joining on another server keeps it", async () => {
    expect((await join("wss://mine.example.net/relay")).joinServer.current).toBe("wss://mine.example.net/relay");
  });

  it("the browser link base goes with the server, unless it was typed", async () => {
    render(<App platform={hostingDesktop({ ...JAKUB, relayUrl: "", webUrl: "https://relay.example.net" }, "online").platform} />);
    await openPlay();
    const host = card("Host a party");
    const server = host.getByLabelText("Server") as HTMLInputElement, web = host.getByLabelText("Browser link base") as HTMLInputElement;
    await waitFor(() => expect((host.getAllByRole("button", { name: "Use default" }) as HTMLButtonElement[]).map((b) => b.disabled)).toEqual([true, true]));
    fireEvent.change(server, { target: { value: "wss://mine.example.net/relay" } });
    expect(web.value).toBe("https://mine.example.net");
    fireEvent.click(host.getAllByRole("button", { name: "Use default" })[0]);
    expect(web.value).toBe("https://relay.example.net");
    fireEvent.change(web, { target: { value: "https://typed.example.net" } });
    fireEvent.change(server, { target: { value: "wss://mine.example.net/relay" } });
    expect(web.value).toBe("https://typed.example.net");
  });
});
