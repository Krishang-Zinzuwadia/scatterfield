import { describe, expect, it } from "vitest";
import {
  isPreviewableMimeType,
  isTextPreview,
  normalizedMimeType,
} from "../app/api/_lib/preview-policy";

describe("inline preview policy", () => {
  it("normalizes MIME parameters and casing", () => {
    expect(normalizedMimeType(" Text/Plain; Charset=UTF-8 ")).toBe("text/plain");
  });

  it("allows passive media and inert text formats", () => {
    for (const mimeType of [
      "image/png",
      "image/jpeg",
      "application/pdf",
      "video/mp4",
      "audio/mpeg",
      "text/plain",
      "text/markdown",
      "application/json",
    ]) {
      expect(isPreviewableMimeType(mimeType)).toBe(true);
    }
    expect(isTextPreview("application/json")).toBe(true);
  });

  it("rejects active document types and arbitrary binary data", () => {
    expect(isPreviewableMimeType("image/svg+xml")).toBe(false);
    expect(isPreviewableMimeType("text/html")).toBe(false);
    expect(isTextPreview("text/html")).toBe(false);
    expect(isPreviewableMimeType("application/octet-stream")).toBe(false);
  });
});
