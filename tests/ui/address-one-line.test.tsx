// DUB-107: "make sure the ip address stays in single line" (Jakub, 24 Dec). 192.168.18.210:6767 had its last digit
// on a second line of the Party panel.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { render } from "@testing-library/react";
import { PlayerLobby, type Mic } from "../../client/ui/src/features/player";
import { PLAYER_IDLE } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const px = (rule: RegExp) => Number(css.match(rule)![1]);

it("the longest IP address and port fit beside Copy and Close lobby", () => {
  const borders = 2;
  const padding = 2 * px(/\n\.party-me\{[^}]*padding:\d+px (\d+)px/);
  const button = px(/\n\.btn\{[^}]*height:(\d+)px/);
  const gap = px(/\n\.row\{[^}]*gap:(\d+)px/);
  const room = px(/\n\.lobby-side\{width:(\d+)px/) - borders - padding - 2 * (button + gap);
  // Every character of Geist Mono is 0.6 of the font size wide.
  const width = "255.255.255.255:65535".length * 0.6 * px(/\n\.party-address\{font-size:(\d+)px/);
  expect(width).toBeLessThanOrEqual(room);
});

it("a player's lobby shows the address as the host's does, without ws://", () => {
  const mic = { devices: [], level: 0 } as unknown as Mic;
  render(<PlayerLobby view={{ ...PLAYER_IDLE, status: "ended" }} mic={mic} address="ws://192.168.18.210:6767" onAgain={() => {}} />);
  expect(document.querySelector(".party-address")!.textContent).toBe("192.168.18.210:6767");
});
