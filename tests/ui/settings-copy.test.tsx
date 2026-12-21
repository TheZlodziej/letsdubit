// DUB-59, Jakub, 20 Dec 19:27: "if there is anything you'd want to copy in the settings (uuid, folders, etc.) make them copy on
// click (add notification in status bar)".
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop, FakeVideos, JAKUB } from "./fakes/platform";

afterEach(cleanup);
const bar = () => document.querySelector(".footer-status")?.textContent;
const red = () => document.querySelector(".footer-error")?.textContent;
const css = readFileSync("client/ui/src/components/app.css", "utf8");

async function open() {
  const d = desktop();
  const videos = new FakeVideos();
  render(<App platform={{ ...d.platform, videos }} />);
  fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
  await screen.findByText(videos.where);
  return { d, videos };
}

describe("Settings: values copy on click (DUB-59)", () => {
  it("the computer ID, projects folder and Library folder copy, and the status bar says so", async () => {
    const { d, videos } = await open();
    for (const [name, text, said] of [
      ["Copy Computer ID", JAKUB.installId, "Computer ID copied"],
      ["Copy Projects folder", d.projects.where, "Projects folder copied"],
      ["Copy Library folder", videos.where, "Library folder copied"],
    ]) {
      const b = screen.getByRole("button", { name });
      expect(b.textContent).toBe(text);
      fireEvent.click(b);
      await waitFor(() => expect(d.clipboard.text).toBe(text));
      await waitFor(() => expect(bar()).toBe(said));
    }
  });

  it("says in red when the system won't copy", async () => {
    const { d } = await open();
    d.clipboard.write = async () => { throw new Error("denied"); };
    fireEvent.click(screen.getByRole("button", { name: "Copy Computer ID" }));
    await waitFor(() => expect(red()).toBe("Couldn't copy. Select it and copy it yourself."));
  });

  it("looks like text, with the copy pointer", () => {
    expect(css).toMatch(/\.copy-value\{[^}]*cursor:copy/);
    expect(css).toMatch(/\.copy-value\{[^}]*background:none/);
  });
});
