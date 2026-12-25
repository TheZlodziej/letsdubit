// DUB-125: "why is this doing the ... on ip address on web?" (Jakub, 25 Dec). Safari rounds a field's width
// down, so a field exactly as wide as its address showed 192.168.18.21… for 192.168.18.210.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { JoinScreen } from "../../client/ui/src/features/join/JoinScreen";
import type { Mic } from "../../client/ui/src/features/player";
import { PLAYER_IDLE } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");

it("the address field has room to spare for its text, and the port stays right after it", () => {
  const mic = { state: "allowed", devices: [], level: 0 } as unknown as Mic;
  render(<JoinScreen code="" name="Ola" view={PLAYER_IDLE} mic={mic} onJoin={() => {}} />);
  fireEvent.click(screen.getByRole("radio", { name: "Local" }));
  const host = screen.getByLabelText("Server address");
  for (const address of ["192.168.18.210", "255.255.255.255", "10.0.0.7"]) {
    fireEvent.change(host, { target: { value: address } });
    const [, chars, spare] = host.style.width.match(/^calc\((\d+)ch \+ (\d+)px\)$/)!.map(Number);
    expect(chars).toBe(address.length);
    expect(spare).toBeGreaterThanOrEqual(2);
    expect(css).toMatch(new RegExp(`\\.fld-mask \\.fld-host\\{[^}]*margin-right:-${spare}px`));
  }
});
