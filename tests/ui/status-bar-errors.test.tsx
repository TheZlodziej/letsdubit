// Jakub, 19 Dec 22:08: "Remember all the errors are red and do not need the "Error:" keyword. All the errors should
// also be separated by pipe (|)".
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { browser, hostingDesktop, JAKUB, playDesktop } from "./fakes/platform";
import { StatusBar, errors as asErrors } from "../../client/ui/src/components/StatusBar";
import { card, openPlay } from "./fakes/play";

const ui = resolve(__dirname, "../../client/ui/src");
const css = readFileSync(resolve(ui, "components/app.css"), "utf8");
const bar = () => document.querySelector(".footer-status")!;
const errors = () => [...bar().querySelectorAll(".footer-error")].map((e) => e.textContent);
afterEach(cleanup);

describe("Errors in the status bar", () => {
  it("have a red icon", () => {
    render(<StatusBar messages={asErrors("No.")} />);
    expect(document.querySelector<HTMLElement>(".message .row")!.style.color).toBe("var(--err)");
    expect(document.querySelector(".message [data-icon=error]")).toBeTruthy();
  });

  it("never start with Error:", () => {
    const files = readdirSync(ui, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((f) => /["'`>]Error: /.test(readFileSync(resolve(ui, f), "utf8")))).toEqual([]);
  });

  it("Play: every error of both cards, each in its own frame; the same one only once", async () => {
    render(<App platform={playDesktop().platform} />);
    await openPlay();
    fireEvent.change(card("Host a party").getByLabelText("Server"), { target: { value: "http://x" } });
    fireEvent.change(card("Host a party").getByLabelText("Browser link base"), { target: { value: "x" } });
    fireEvent.change(card("Join a party").getByLabelText("Server"), { target: { value: "ws://" } });
    const all = ["Use an address that starts with ws:// or wss://.", "Use an address that starts with http:// or https://.", "Add the server name after ws:// or wss://."];
    expect(errors()).toEqual(all);
    expect(document.querySelectorAll(".footer-status .message")).toHaveLength(3);
    fireEvent.change(card("Join a party").getByLabelText("Server"), { target: { value: "http://y" } });
    expect(errors()).toEqual(all.slice(0, 2));
  });

  it("the web's Join: a wrong port and a taken name together", async () => {
    const b = browser();
    render(<App platform={b.platform} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Local" }));
    fireEvent.change(screen.getByLabelText("Server address"), { target: { value: "192.168.1.20" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ola" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    act(() => b.player.emit({ status: "refused", error: "name_taken" }));
    fireEvent.change(screen.getByLabelText("Port"), { target: { value: "80" } });
    await waitFor(() => expect(errors()).toEqual(["Use a port from 1024 to 65535.", "Ola is taken. Pick another name."]));
    expect(errors()).toHaveLength(2);
  });

  // The port is on Play's Host card since DUB-50.
  it("the local server's port and Settings show a wrong field there too", async () => {
    render(<App platform={hostingDesktop(JAKUB, "local").platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Play" }));
    fireEvent.change(await screen.findByLabelText("Port"), { target: { value: "80" } });
    expect(errors()).toEqual(["Use a port from 1024 to 65535."]);
    expect(screen.getAllByText("Use a port from 1024 to 65535.")).toHaveLength(1);
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "" } });
    expect(errors()).toEqual(["Type a name."]);
    expect(screen.getAllByText("Type a name.")).toHaveLength(1);
  });

  it("a note about a problem is red, one about a success isn't", async () => {
    const d = hostingDesktop(JAKUB, "local");
    await d.server.start(7777);
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
    const copy = await screen.findByRole("button", { name: "Copy server address" }) as HTMLButtonElement;
    await waitFor(() => expect(copy.disabled).toBe(false));
    fireEvent.click(copy);
    await waitFor(() => expect(bar().textContent).toBe("Address copied."));
    expect(errors()).toEqual([]);
    d.clipboard.write = async () => { throw new Error("no"); };
    fireEvent.click(copy);
    await waitFor(() => expect(errors()).toEqual(["Failed to copy it. Select it and copy it yourself."]));
  });
});
