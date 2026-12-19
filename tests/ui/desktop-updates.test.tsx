// DUB-37 (Jakub, 18 Dec): "How can we implement updating through the app so the user doesn't have to download it again?"
// On start the app asks its release for a newer build and offers it in an Update available dialog.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { IDLE, updatingDesktop } from "./fakes/platform";

const h1 = (name: string) => screen.findByRole("heading", { level: 1, name });
const dialog = () => screen.findByRole("alertdialog", { name: "Update available" });
const noDialog = () => expect(screen.queryByRole("alertdialog", { name: "Update available" })).toBeNull();
afterEach(cleanup);

describe("In-app updates (DUB-37)", () => {
  // AC3
  it("offers a newer version on start, naming the new and the current version", async () => {
    const d = updatingDesktop();
    render(<App platform={d.platform} />);
    const dlg = await dialog();
    expect(dlg.textContent).toContain("Let's dub it! 0.1.58 is out (you have 0.1.52).");
    expect(dlg.textContent).toContain("The app restarts to finish.");
    expect(within(dlg).getByRole("button", { name: "Update and restart" }).className).toBe("btn pri");
    expect(d.updates.checks).toBe(1);
  });

  it("shows nothing when there's no newer version", async () => {
    const d = updatingDesktop(null);
    render(<App platform={d.platform} />);
    await h1("Projects");
    await waitFor(() => expect(d.updates.checks).toBe(1));
    noDialog();
  });

  it("shows nothing when the check fails (no network, release being replaced)", async () => {
    const d = updatingDesktop("fail");
    render(<App platform={d.platform} />);
    await h1("Projects");
    await waitFor(() => expect(d.updates.checks).toBe(1));
    noDialog();
  });

  it("doesn't ask during the setup wizard", async () => {
    const d = updatingDesktop();
    d.profile.current = null;
    render(<App platform={d.platform} />);
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Projects" })).toBeNull());
    expect(d.updates.checks).toBe(0);
  });

  // AC4
  it("Later closes the dialog and downloads nothing", async () => {
    const d = updatingDesktop();
    render(<App platform={d.platform} />);
    fireEvent.click(within(await dialog()).getByRole("button", { name: "Later" }));
    noDialog();
    expect(d.updates.installs).toBe(0);
  });

  it("Update and restart installs, showing the percent with the buttons off", async () => {
    const d = updatingDesktop();
    render(<App platform={d.platform} />);
    fireEvent.click(within(await dialog()).getByRole("button", { name: "Update and restart" }));
    expect(d.updates.installs).toBe(1);
    act(() => d.updates.step(42));
    const dlg = await dialog();
    expect(dlg.textContent).toContain("Downloading… 42%");
    expect((within(dlg).getByRole("button", { name: "Later" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(dlg).getByRole("button", { name: "Update and restart" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a failed install says why, and Close keeps the app as it is", async () => {
    const d = updatingDesktop();
    render(<App platform={d.platform} />);
    fireEvent.click(within(await dialog()).getByRole("button", { name: "Update and restart" }));
    await act(async () => d.updates.fail("signature verification failed"));
    const dlg = await dialog();
    expect(dlg.textContent).toContain("Couldn't update: signature verification failed");
    fireEvent.click(within(dlg).getByRole("button", { name: "Close" }));
    noDialog();
  });

  // AC5
  it("waits while you host a party, and opens once it's over", async () => {
    const d = updatingDesktop();
    d.host.view = { ...IDLE, status: "open", code: "KXR-428" };
    render(<App platform={d.platform} />);
    await waitFor(() => expect(d.updates.checks).toBe(1));
    await act(async () => {});
    noDialog();
    act(() => d.host.emit(IDLE));
    await dialog();
  });

  it("waits while Settings has unsaved changes", async () => {
    const d = updatingDesktop();
    let answer!: (v: { version: string; current: string }) => void;
    d.updates.check = () => new Promise((r) => { d.updates.checks++; answer = r; });
    render(<App platform={d.platform} />);
    await h1("Projects");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kuba" } });
    await act(async () => answer({ version: "0.1.58", current: "0.1.52" }));
    noDialog();
  });
});
