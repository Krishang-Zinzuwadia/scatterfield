import { describe, expect, it } from "vitest";
import { parseSingleByteRange } from "../app/api/_lib/byte-range";

describe("single byte range parsing", () => {
  it("supports bounded, open-ended, and suffix ranges", () => {
    expect(parseSingleByteRange("bytes=2-5", 10)).toEqual({ offset: 2, length: 4 });
    expect(parseSingleByteRange("bytes=7-", 10)).toEqual({ offset: 7, length: 3 });
    expect(parseSingleByteRange("bytes=-4", 10)).toEqual({ offset: 6, length: 4 });
  });

  it("caps an end beyond the object and a suffix beyond its size", () => {
    expect(parseSingleByteRange("bytes=8-99", 10)).toEqual({ offset: 8, length: 2 });
    expect(parseSingleByteRange("bytes=-99", 10)).toEqual({ offset: 0, length: 10 });
  });

  it("rejects malformed, multiple, reversed, and unsatisfiable ranges", () => {
    expect(parseSingleByteRange("bytes=", 10)).toBeNull();
    expect(parseSingleByteRange("bytes=0-1,4-5", 10)).toBeNull();
    expect(parseSingleByteRange("bytes=7-2", 10)).toBeNull();
    expect(parseSingleByteRange("bytes=10-", 10)).toBeNull();
    expect(parseSingleByteRange("bytes=-0", 10)).toBeNull();
    expect(parseSingleByteRange("bytes=-1", 0)).toBeNull();
  });
});
