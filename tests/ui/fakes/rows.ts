import { screen, waitFor } from "@testing-library/react";

/** A table's rows without its header. */
export const rows = () => screen.queryAllByRole("row").filter((r) => r.classList.contains("tr"));

/** The same, once there are some. */
export const findRows = () => waitFor(() => {
  const found = rows();
  if (!found.length) throw new Error("no rows yet");
  return found;
});
