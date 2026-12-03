import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api.js";
import { MAX_UPLOAD_BYTES, shrinkPhoto } from "../shrinkPhoto.js";
import { fakeFetch } from "./fakeFetch.js";

const photo = (name, bytes, type = "image/jpeg") => new File([new Uint8Array(bytes)], name, { type });

afterEach(() => vi.unstubAllGlobals());

describe("shrinking photos before upload", () => {
  it("sends the original when the browser can't shrink it", async () => {
    const file = photo("leak.jpg", 1000);
    expect(await shrinkPhoto(file)).toBe(file); // jsdom has no createImageBitmap
  });

  it("leaves GIFs alone, since they may be animated", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn());
    const gif = photo("drip.gif", 1000, "image/gif");
    expect(await shrinkPhoto(gif)).toBe(gif);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it("refuses photos that add up to more than one request can carry, before sending anything", async () => {
    const fetchMock = fakeFetch({});
    const big = [photo("a.jpg", MAX_UPLOAD_BYTES / 2 + 1), photo("b.jpg", MAX_UPLOAD_BYTES / 2 + 1)];
    await expect(api.reportIssue({ title: "Leak" }, big)).rejects.toThrow(/more than the 4 MB/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
