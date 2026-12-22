import { describe, it, expect } from "vitest";
import { aiAllowed, parseAiMode } from "../aiGovernance";

describe("aiGovernance", () => {
  it("parses unknown values as ON", () => {
    expect(parseAiMode(undefined)).toBe("ON");
    expect(parseAiMode("junk")).toBe("ON");
    expect(parseAiMode("ALL_PAUSED")).toBe("ALL_PAUSED");
  });
  it("applies the three modes", () => {
    expect(aiAllowed("ON", "automatic")).toBe(true);
    expect(aiAllowed("AUTO_PAUSED", "automatic")).toBe(false);
    expect(aiAllowed("AUTO_PAUSED", "interactive")).toBe(true);
    expect(aiAllowed("ALL_PAUSED", "interactive")).toBe(false);
    expect(aiAllowed("ALL_PAUSED", "automatic")).toBe(false);
  });
});
