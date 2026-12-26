// DUB-4 AC2: the UI checks names and relay addresses with the same cases as client/core.
import cases from "../fixtures/profile-cases.json";
import { checkName, checkRelay, checkWeb, relayMessage } from "../../client/ui/src/features/profile/rules";

describe("profile rules", () => {
  it.each(cases.names)("name %j", (c) => {
    expect(checkName(c.input)).toBe((c as { error?: string }).error ?? null);
  });

  it.each(cases.relays)("relay %j", (c) => {
    expect(checkRelay(c.input)).toBe((c as { error?: string }).error ?? null);
  });

  it.each(cases.webs)("browser join page %j", (c) => {
    expect(checkWeb(c.input)).toBe((c as { error?: string }).error ?? null);
  });

  // DUB-20 AC2
  it("says how to write an IPv6 address", () => {
    expect(relayMessage["ipv6_brackets" as keyof typeof relayMessage]).toBe("Put an IPv6 address in square brackets, like ws://[2001:db8::7]:7777.");
  });
});
