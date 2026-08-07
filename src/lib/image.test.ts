import { describe, it, expect } from "vitest";
import { targetSize, MAX_EDGE } from "./image";

describe("targetSize", () => {
  it("leaves small images untouched", () => {
    expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("leaves an image exactly at the limit untouched", () => {
    expect(targetSize(MAX_EDGE, 500)).toEqual({ width: MAX_EDGE, height: 500 });
  });

  it("scales a landscape image down to the max long edge", () => {
    expect(targetSize(4000, 3000)).toEqual({ width: MAX_EDGE, height: 768 });
  });

  it("scales a portrait image down to the max long edge", () => {
    expect(targetSize(3000, 4000)).toEqual({ width: 768, height: MAX_EDGE });
  });

  it("handles a square image", () => {
    expect(targetSize(2048, 2048)).toEqual({ width: MAX_EDGE, height: MAX_EDGE });
  });

  it("never returns a zero dimension for extreme aspect ratios", () => {
    const { width, height } = targetSize(10000, 3);
    expect(width).toBeGreaterThan(0);
    expect(height).toBeGreaterThan(0);
  });
});
