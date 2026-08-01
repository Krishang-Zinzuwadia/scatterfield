import { describe, expect, it } from "vitest";

import { formatBytes, safeFileName, transferPercent } from "./format";

describe("mobile formatting", () => {
  it("formats file sizes for compact rows", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(20 * 1024 * 1024)).toBe("20 MB");
  });

  it("clamps transfer progress", () => {
    expect(transferPercent(50, 100)).toBe(50);
    expect(transferPercent(120, 100)).toBe(100);
    expect(transferPercent(1, 0)).toBe(0);
  });

  it("sanitizes platform-sensitive file names", () => {
    expect(safeFileName('draft:final?.pdf')).toBe("draft-final-.pdf");
  });
});

