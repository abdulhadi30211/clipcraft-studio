import { bearerFrom } from "./yt-validate";

const BASE = "https://vidkraken.com/api/v2";

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export function apiError(error: string, code: string, status: number): Response {
  return jsonResponse({ error, code }, status);
}

/** The visitor's own VidKraken key, or a ready 401 response when it is missing. */
export function requireKey(request: Request): { key: string } | { response: Response } {
  const key = bearerFrom(request.headers.get("authorization"));
  if (!key) {
    return {
      response: apiError("Add your API key in Settings first.", "UNAUTHORIZED", 401),
    };
  }
  return { key };
}

export async function vidkraken(
  path: string,
  key: string,
  init: { method?: "GET" | "POST"; body?: unknown; signal?: AbortSignal } = {},
): Promise<{ status: number; data: Record<string, unknown> }> {
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  const req: RequestInit = { method: init.method ?? "GET", headers };
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    req.body = JSON.stringify(init.body);
  }
  if (init.signal) req.signal = init.signal;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, req);
  } catch (err) {
    console.error("vidkraken request failed", path, err);
    return {
      status: 502,
      data: { error: "The download service could not be reached.", code: "UPSTREAM_UNREACHABLE" },
    };
  }
  let data: Record<string, unknown>;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = { error: `The download service answered ${res.status}.`, code: "UPSTREAM_ERROR" };
  }
  return { status: res.status, data };
}
