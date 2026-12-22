// Getting around Settings (DUB-81): one section shows at a time.
import { fireEvent, screen, within } from "@testing-library/react";

export type SettingsSection = "Profile" | "Audio" | "Appearance" | "Storage" | "Models";

/** Opens one of Settings' sections, with Settings on screen. */
export async function openSection(name: SettingsSection) {
  const sections = await screen.findByRole("navigation", { name: "Settings sections" });
  fireEvent.click(within(sections).getByRole("button", { name }));
  return screen.findByRole("region", { name });
}

/** Settings from the sidebar, at `section`. */
export async function openSettings(section: SettingsSection) {
  fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
  return openSection(section);
}
