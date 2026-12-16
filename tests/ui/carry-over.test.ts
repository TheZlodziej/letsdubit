// DUB-23: settings this browser kept under the old name come along.
import { beforeEach, describe, expect, it } from "vitest";
import { carryOverKeys } from "../../client/ui/src/adapters/browser";

const OLD_MIC = "dubparty.mic";
const OLD_SIZES = "dubparty.editor.sizes";
const OLD_HOSTING = "dubparty.hosting";

describe("Settings saved under the old name are kept (DUB-23)", () => {
  beforeEach(() => localStorage.clear());

  it("moves each old key to the new name", () => {
    localStorage.setItem(OLD_MIC, "mic-2");
    localStorage.setItem(OLD_SIZES, "[30,70]");
    localStorage.setItem("other.key", "x");
    carryOverKeys();
    expect(localStorage.getItem("letsdubit.mic")).toBe("mic-2");
    expect(localStorage.getItem("letsdubit.editor.sizes")).toBe("[30,70]");
    expect(localStorage.getItem(OLD_MIC)).toBeNull();
    expect(localStorage.getItem(OLD_SIZES)).toBeNull();
    expect(localStorage.getItem("other.key")).toBe("x");
  });

  it("keeps a value already saved under the new name", () => {
    localStorage.setItem(OLD_HOSTING, "online");
    localStorage.setItem("letsdubit.hosting", "local");
    carryOverKeys();
    expect(localStorage.getItem("letsdubit.hosting")).toBe("local");
    expect(localStorage.getItem(OLD_HOSTING)).toBeNull();
  });
});
