// Client-safe checks shared by the /api/yt/* routes and their tests.

export const VIDEO_FORMATS = ["360", "480", "720", "1080"] as const;
export type VideoFormat = (typeof VIDEO_FORMATS)[number];

const YT_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtube-nocookie.com",
]);

/** True only for an https link to one YouTube video (watch, youtu.be, shorts, live, embed). */
export function isYouTubeVideoUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || !YT_HOSTS.has(u.hostname.toLowerCase())) return false;
  const id = /^[A-Za-z0-9_-]{11}$/;
  if (u.hostname.toLowerCase() === "youtu.be") return id.test(u.pathname.slice(1));
  if (u.pathname === "/watch") return id.test(u.searchParams.get("v") ?? "");
  const m = /^\/(shorts|live|embed)\/([^/]+)\/?$/.exec(u.pathname);
  return !!m && id.test(m[2] ?? "");
}

/** The finished file may only be fetched from VidKraken's own https hosts. */
export function isAllowedDownloadUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  const host = u.hostname.toLowerCase();
  return u.protocol === "https:" && (host === "vidkraken.com" || host.endsWith(".vidkraken.com"));
}

export function isJobId(value: string): boolean {
  return /^[A-Za-z0-9_-]{6,80}$/.test(value);
}

/** Pulls the visitor's key out of an "Authorization: Bearer ..." header. */
export function bearerFrom(header: string | null): string | null {
  const m = /^Bearer ([\x21-\x7e]{8,200})$/.exec(header ?? "");
  return m ? (m[1] ?? null) : null;
}

/** A clip range is valid when both ends are whole seconds and the end is after the start. */
export function isValidRange(start: number | undefined, end: number | undefined): boolean {
  if (start !== undefined && (!Number.isInteger(start) || start < 0)) return false;
  if (end !== undefined && (!Number.isInteger(end) || end <= 0)) return false;
  if (start !== undefined && end !== undefined && end <= start) return false;
  return true;
}
