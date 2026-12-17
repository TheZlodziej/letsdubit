// DUB-31, Jakub (17 Dec 16:13): "the local lobby should not need a code because you cannot make 2 lobbies on the
// same self-hosted server"; "the online website should allow players to join to local server (preferrably through
// url - lobby params in query params)"; Local server "should be located next to the settings (on the bottom on the
// left bar)".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { codeFrom, serverFrom } from "../../client/ui/src/adapters/browser";
import { browser, desktopJoiner, hostingDesktop, JAKUB } from "./fakes/platform";

const OPEN = { status: "open" as const, code: "KXR-428", joinLink: null, players: [] };
const panel = () => screen.getByRole("complementary", { name: "Lobby" });

async function hostLocal(d: ReturnType<typeof hostingDesktop>) {
  await d.server.start(7777);
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
  await screen.findByRole("radiogroup", { name: "Where to host" });
}

describe("Local multiplayer (DUB-31)", () => {
  it("Local server sits at the bottom of the sidebar, next to Settings", async () => {
    const d = hostingDesktop();
    render(<App platform={d.platform} />);
    const nav = await screen.findByRole("navigation", { name: "App" });
    const links = within(nav).getAllByRole("link").map((a) => a.getAttribute("aria-label"));
    expect(links.slice(-2)).toEqual(["Local server", "Settings"]);
    // Below the gap that pushes Settings down, not with the Library items.
    const server = within(nav).getByRole("link", { name: "Local server" });
    expect(server.previousElementSibling?.getAttribute("aria-label")).not.toBe("Join a party");
    expect(server.previousElementSibling?.tagName).toBe("SPAN");
  });

  it("a local lobby is opened, not given a code, and shows the address players join", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await hostLocal(d);
    expect(screen.queryByRole("button", { name: /Generate a code/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open the lobby" }));
    expect(d.host.started).toEqual(["ws://127.0.0.1:7777"]);
    act(() => d.host.emit(OPEN));
    expect(panel().textContent).not.toContain("KXR-428");
    expect(within(panel()).queryByRole("button", { name: /New code/ })).toBeNull();
    fireEvent.click(within(panel()).getByRole("button", { name: "ws://192.168.1.20:7777, click to copy" }));
    await waitFor(() => expect(d.clipboard.text).toBe("ws://192.168.1.20:7777"));
    fireEvent.click(within(panel()).getByRole("button", { name: "Copy browser link" }));
    await waitFor(() => expect(d.clipboard.text).toBe("http://localhost:8080/?server=ws://192.168.1.20:7777"));
  });

  // Found in my play check: the relay's code still showed in the title bar and the sidebar.
  it("a local lobby's code shows nowhere: the title says Lobby, the sidebar Party", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await hostLocal(d);
    act(() => d.host.emit(OPEN));
    await waitFor(() => expect(document.title).not.toContain("KXR-428"));
    expect(document.body.textContent).not.toContain("KXR-428");
    expect(within(screen.getByRole("navigation", { name: "App" })).getByText("Party")).toBeTruthy();
  });

  it("the browser link uses the online relay's website when there is no Browser link base", async () => {
    const d = hostingDesktop({ ...JAKUB, webUrl: "" }, "local");
    await hostLocal(d);
    act(() => d.host.emit(OPEN));
    fireEvent.click(await within(panel()).findByRole("button", { name: "Copy browser link" }));
    await waitFor(() => expect(d.clipboard.text).toBe("https://relay.example.net/?server=ws://192.168.1.20:7777"));
  });

  it("a server that has a party already says so", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await hostLocal(d);
    act(() => d.host.emit({ status: "taken", code: null, joinLink: null, players: [] }));
    expect(within(panel()).getByRole("alert").textContent).toBe("This server already has a party.");
    fireEvent.click(within(panel()).getByRole("button", { name: "Try again" }));
    expect(d.host.started).toEqual(["ws://127.0.0.1:7777"]);
  });

  it("joining on the desktop: Local asks for the server only and joins without a code", async () => {
    const d = desktopJoiner({ saved: "ws://192.168.1.20:7777" });
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Join a party" }));
    const kind = await screen.findByRole("radiogroup", { name: "Where the party is" });
    expect(within(kind).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Local", "Online"]);
    fireEvent.click(within(kind).getByRole("radio", { name: "Local" }));
    expect(screen.queryByLabelText("Lobby code")).toBeNull();
    expect((screen.getByLabelText("Party server") as HTMLInputElement).value).toBe("ws://192.168.1.20:7777");
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    expect(d.player.joins).toEqual([{ code: "", name: "Jakub", server: "ws://192.168.1.20:7777" }]);
    fireEvent.click(within(kind).getByRole("radio", { name: "Online" }));
    expect(screen.getByLabelText("Lobby code")).toBeTruthy();
  });

  // Jakub, 17 Dec 16:55: "code=null|number (null=local lobby) [null is local, if passed the thing will automatically
  // fill in]", "server=string (server address that is default put int)".
  it("the website opened with ?server= and no code: the address filled in, name and microphone, no code", async () => {
    const b = browser();
    render(<App platform={{ ...b.platform, localServer: "ws://192.168.1.20:7777" }} />);
    await screen.findByRole("button", { name: "Join party" });
    expect(screen.queryByLabelText("Lobby code")).toBeNull();
    const field = screen.getByLabelText("Party server") as HTMLInputElement;
    expect(field.value).toBe("ws://192.168.1.20:7777");
    fireEvent.change(field, { target: { value: "ws://192.168.1.21:7777" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ola" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    expect(b.player.joins).toEqual([{ code: "", name: "Ola", server: "ws://192.168.1.21:7777" }]);
  });

  it("the website opened with ?server= and ?code=: both filled in", async () => {
    const b = browser("KXR428");
    render(<App platform={{ ...b.platform, localServer: "wss://dub.example.net/relay" }} />);
    await screen.findByRole("button", { name: "Join party" });
    expect((screen.getByLabelText("Lobby code") as HTMLInputElement).value).toBe("KXR428");
    expect((screen.getByLabelText("Party server") as HTMLInputElement).value).toBe("wss://dub.example.net/relay");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ola" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    expect(b.player.joins).toEqual([{ code: "KXR-428", name: "Ola", server: "wss://dub.example.net/relay" }]);
  });

  // Jakub, 17 Dec 16:55: "do self-signed https" (for the web app the local server can host).
  it("Local server: a Web app switch, off at first, starts the server serving the web app too", async () => {
    const d = hostingDesktop(JAKUB, "local");
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    const web = await screen.findByRole("switch", { name: "Web app" });
    expect(web.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(web);
    expect(web.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(d.server.webs).toEqual([true]));
    await waitFor(() => expect((screen.getByRole("switch", { name: "Web app" }) as HTMLButtonElement).disabled).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Copy web app address" }));
    await waitFor(() => expect(d.clipboard.text).toBe("https://192.168.1.20:6767"));
  });

  it("with the web app on, the lobby's browser link opens it on this server", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777, true);
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    await screen.findByRole("radiogroup", { name: "Where to host" });
    act(() => d.host.emit(OPEN));
    fireEvent.click(within(panel()).getByRole("button", { name: "Copy browser link" }));
    await waitFor(() => expect(d.clipboard.text).toBe("https://192.168.1.20:7777/?server=wss://192.168.1.20:7777"));
  });

  it("the link's query names the server, and ?code= the lobby (code=null: none)", () => {
    expect(serverFrom("?server=ws://192.168.1.20:7777")).toBe("ws://192.168.1.20:7777");
    expect(serverFrom("?server=ws%3A%2F%2F%5Bfd00%3A%3A20%5D%3A7777")).toBe("ws://[fd00::20]:7777");
    expect(serverFrom("?server=http://evil")).toBeUndefined();
    expect(serverFrom("")).toBeUndefined();
    expect(codeFrom("?code=kxr-428")).toBe("kxr-428");
    expect(codeFrom("?code=null")).toBeUndefined();
    expect(codeFrom("?x=1")).toBeUndefined();
  });
});
