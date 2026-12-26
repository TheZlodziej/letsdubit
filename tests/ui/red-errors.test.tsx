// DUB-47. Jakub, 19 Dec 22:22: "this error should be in red (as well as all the other errors - if they aren't make a
// separate task that will fix all of the errors)".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop, FakeMic, updatingDesktop } from "./fakes/platform";
import { openSettings } from "./fakes/settings";

afterEach(cleanup);
const red = () => [...document.querySelectorAll(".footer-status .footer-error")].map((e) => e.textContent);

describe("Every error is red", () => {
  it("a failed update", async () => {
    const d = updatingDesktop();
    render(<App platform={d.platform} />);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Update and restart" }));
    await act(async () => d.updates.fail("signature verification failed"));
    const dialog = screen.getByText(/^Failed to update/).closest(".dialog")!;
    expect(dialog.querySelector<HTMLElement>(".dialog-top > .row")!.style.color).toBe("var(--err)");
  });

  it("Settings: a model that can't be downloaded, in the status bar until the next try", async () => {
    const d = desktop();
    d.speech.none();
    render(<App platform={d.platform} />);
    await openSettings("Models");
    fireEvent.click(await screen.findByRole("button", { name: "Download models" }));
    await waitFor(() => expect(d.speech.running()).toBeTruthy());
    await act(async () => d.speech.fail("@no_server"));
    expect(red()).toEqual(["Failed to download the models because the server can't be reached (check your internet connection). Press Download to try again."]);
    expect(document.querySelector("[data-speech-model] [role=alert]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Download models" }));
    await waitFor(() => expect(red()).toEqual([]));
  });

  it("the setup wizard: the same, and it goes away with the step", async () => {
    const d = desktop(null);
    d.speech.none();
    render(<App platform={{ ...d.platform, mic: new FakeMic() }} />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Jakub" } });
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(await screen.findByRole("button", { name: "Download models" }));
    await waitFor(() => expect(d.speech.running()).toBeTruthy());
    await act(async () => d.speech.fail("@no_server"));
    expect(red()).toEqual(["Failed to download the models because the server can't be reached (check your internet connection). Press Download to try again."]);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(red()).toEqual([]);
  });

  it("the setup wizard: a projects folder that can't be used", async () => {
    const d = desktop(null);
    d.projects.setFolder = async () => { throw "@no_permission"; };
    render(<App platform={{ ...d.platform, mic: new FakeMic() }} />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Jakub" } });
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(await screen.findByRole("button", { name: "Change Projects folder" }));
    // It is changed on Finish (DUB-145).
    await screen.findByText("D:\\Dubbing");
    while (!screen.queryByRole("button", { name: "Finish" })) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(red()).toEqual(["Failed to change the projects folder because the app isn't allowed to use this file or folder."]));
  });
});
