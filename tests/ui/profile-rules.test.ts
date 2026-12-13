// DUB-4 AC2: the UI checks names and relay addresses with the same cases as client/core.
import cases from "../fixtures/profile-cases.json";
import { checkName, checkRelay, checkWeb } from "../../client/ui/src/features/profile/rules";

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
});
