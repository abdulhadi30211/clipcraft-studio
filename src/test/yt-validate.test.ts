import { describe, expect, it } from "vitest";
import {
  bearerFrom,
  isAllowedDownloadUrl,
  isJobId,
  isValidRange,
  isYouTubeVideoUrl,
} from "@/lib/yt-validate";

describe("YouTube link check", () => {
  it("accepts single-video links", () => {
    for (const u of [
      "https://youtu.be/dQw4w9WgXcQ",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s",
      "https://youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/live/dQw4w9WgXcQ",
    ])
      expect(isYouTubeVideoUrl(u)).toBe(true);
  });
  it("rejects channels, other sites and non-https links", () => {
    for (const u of [
      "https://www.youtube.com/@somechannel",
      "https://www.youtube.com/playlist?list=PL123",
      "https://evil.example/watch?v=dQw4w9WgXcQ",
      "http://youtu.be/dQw4w9WgXcQ",
      "not a url",
    ])
      expect(isYouTubeVideoUrl(u)).toBe(false);
  });
});

describe("file address check", () => {
  it("only allows https VidKraken hosts", () => {
    expect(isAllowedDownloadUrl("https://proxy.vidkraken.com/media/abc.mp4")).toBe(true);
    expect(isAllowedDownloadUrl("https://vidkraken.com/x.mp4")).toBe(true);
    expect(isAllowedDownloadUrl("http://proxy.vidkraken.com/media/abc.mp4")).toBe(false);
    expect(isAllowedDownloadUrl("https://vidkraken.com.evil.example/x.mp4")).toBe(false);
    expect(isAllowedDownloadUrl("https://169.254.169.254/latest")).toBe(false);
  });
});

describe("request checks", () => {
  it("reads only well-formed bearer keys", () => {
    expect(bearerFrom("Bearer abcdefgh-1234")).toBe("abcdefgh-1234");
    expect(bearerFrom("Bearer short")).toBeNull();
    expect(bearerFrom("Basic abcdefgh-1234")).toBeNull();
    expect(bearerFrom(null)).toBeNull();
  });
  it("validates job ids and clip ranges", () => {
    expect(isJobId("69cfc45e8a3b4d2f9c1e0a7b")).toBe(true);
    expect(isJobId("../me")).toBe(false);
    expect(isValidRange(30, 90)).toBe(true);
    expect(isValidRange(undefined, undefined)).toBe(true);
    expect(isValidRange(90, 30)).toBe(false);
    expect(isValidRange(1.5, 9)).toBe(false);
    expect(isValidRange(-1, 9)).toBe(false);
  });
});
