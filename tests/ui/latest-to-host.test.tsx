// DUB-206 (Jakub, 31 Dec): "lock creating online lobby if you dont have latest version".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { updatingDesktop } from "./fakes/platform";
import { card, openPlay, pressHost } from "./fakes/play";

const OFFER = { version: "0.1.58", current: "0.1.52" };
const host = () => card("Host a party");
const dialog = () => screen.findByRole("alertdialog", { name: "Update available" });
const later = async () => fireEvent.click(within(await dialog()).getByRole("button", { name: "Later" }));
const pick = (name: string) => fireEvent.click(host().getByRole("radio", { name }));
/** Play in an app that was the latest when it started. */
async function openLatest() {
  const d = updatingDesktop(null);
  render(<App platform={d.platform} />);
  await openPlay();
  await waitFor(() => expect(d.updates.checks).toBe(1));
  await waitFor(() => expect((host().getByRole("button", { name: "Host party" }) as HTMLButtonElement).disabled).toBe(false));
  return d;
}
afterEach(cleanup);

describe("Hosting online needs the latest version (DUB-206)", () => {
  it("with a newer version out, Online has Update instead of Host party, also after Later", async () => {
    const d = updatingDesktop();
    render(<App platform={d.platform} />);
    await later();
    await openPlay();
    expect(host().getByText("Update the app to host online.")).toBeTruthy();
    expect(host().queryByRole("button", { name: "Host party" })).toBeNull();
    fireEvent.click(host().getByRole("button", { name: "Update" }));
    await later();
    expect(host().getByRole("button", { name: "Update" })).toBeTruthy();
    expect(d.host.starts).toBe(0);
  });

  it("Local still hosts", async () => {
    const d = updatingDesktop();
    render(<App platform={d.platform} />);
    await later();
    await openPlay();
    pick("Local");
    await pressHost(d.host);
  });

  it("a version that came out since the app started locks it when Host party is pressed", async () => {
    const d = await openLatest();
    d.updates.offer = OFFER;
    fireEvent.click(host().getByRole("button", { name: "Host party" }));
    await later();
    expect(d.host.starts).toBe(0);
    expect(host().getByRole("button", { name: "Update" })).toBeTruthy();
  });

  it("the latest version hosts, and so does one that can't find out", async () => {
    const d = await openLatest();
    await pressHost(d.host);
    cleanup();
    const e = await openLatest();
    e.updates.offer = "fail";
    await pressHost(e.host);
  });

  it("while it looks, Host party is off; leaving Play or picking Local opens no lobby", async () => {
    for (const away of [() => fireEvent.click(screen.getByRole("link", { name: "Settings" })), () => pick("Local")]) {
      const d = await openLatest();
      let answer!: (v: null) => void;
      d.updates.check = () => new Promise((r) => { answer = r; });
      const go = host().getByRole("button", { name: "Host party" }) as HTMLButtonElement;
      fireEvent.click(go);
      expect(go.disabled).toBe(true);
      away();
      await act(async () => answer(null));
      expect(d.host.starts).toBe(0);
      cleanup();
    }
  });
});
