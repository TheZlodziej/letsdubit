import { fireEvent, waitFor, within } from "@testing-library/react";

/** Presses Create project once it can be pressed: it's off until the dialog knows the models are here. */
export async function create(dialog: HTMLElement) {
  const button = within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement;
  await waitFor(() => { if (button.disabled) throw new Error("Create project is still off"); });
  fireEvent.click(button);
}
