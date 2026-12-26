// DUB-192, Jakub, 26 Dec: "Online lobby and local lobbies dont work on local network, mac didnt ask me if it could go
// through firewall and online ... it says lobby with this code does not exist".
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { JAKUB, desktopJoiner, hostingDesktop } from "./fakes/platform";
import { card, hostParty, openPlay, openServerTab } from "./fakes/play";

const BLOCKED = "Your Mac's firewall blocks Let's dub it!, so other devices can't join. Allow it in System Settings > Network > Firewall > Options.";

const ALL = "Your Mac's firewall blocks all incoming connections, so other devices can't join. Turn that off in System Settings > Network > Firewall > Options.";

// "can we have popup for the temporary firewall exception?? like we do on windows" (Jakub, 26 Dec).
describe("A Local party the Mac's firewall blocks", () => {
  const hostLocal = async (blocked: "app" | "all", password = true) => {
    const d = hostingDesktop(JAKUB, "local");
    d.server.state = { ...d.server.state, blocked };
    d.server.password = password;
    render(<App platform={d.platform} />);
    await hostParty(d.host);
    return d;
  };
  const popup = () => screen.queryByRole("alertdialog", { name: "Let other devices join?" });
  const press = (name: string) => fireEvent.click(within(popup()!).getByRole("button", { name }));

  it("asks as soon as it opens, and Allow has macOS let the players in", async () => {
    const d = await hostLocal("app");
    expect(d.server.allows).toEqual([]);
    press("Allow");
    await waitFor(() => expect(screen.queryByText(BLOCKED)).toBeNull());
    expect(d.server.allows).toEqual(["Let's dub it! wants to let players on other devices join your party."]);
    expect(popup()).toBeNull();
  });

  it("Cancel keeps the party and leaves the warning, in the lobby and on Local server, which can ask again", async () => {
    const d = await hostLocal("app");
    press("Cancel");
    expect(d.server.allows).toEqual([]);
    expect(screen.getByText(BLOCKED)).toBeTruthy();
    await openServerTab();
    expect(await screen.findByText(BLOCKED)).toBeTruthy();
    expect(popup()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(popup()).toBeTruthy();
  });

  it("without the password the warning stays", async () => {
    const d = await hostLocal("app", false);
    press("Allow");
    await waitFor(() => expect(d.server.allows).toHaveLength(1));
    expect(popup()).toBeNull();
    expect(await screen.findByText(BLOCKED)).toBeTruthy();
  });

  it("the warning goes once the app is allowed in System Settings", async () => {
    const d = await hostLocal("app");
    press("Cancel");
    d.server.state = { ...d.server.state, blocked: null };
    await waitFor(() => expect(screen.queryByText(BLOCKED)).toBeNull(), { timeout: 3000 });
  });

  it("a firewall that blocks every app is only explained: allowing this one wouldn't help", async () => {
    await hostLocal("all");
    expect(await screen.findByText(ALL)).toBeTruthy();
    expect(popup()).toBeNull();
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
  });

  it("isn't said in an Online lobby", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.server.state = { ...d.server.state, blocked: "app" };
    render(<App platform={d.platform} />);
    await hostParty(d.host);
    expect(screen.queryByText(BLOCKED)).toBeNull();
    expect(popup()).toBeNull();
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
