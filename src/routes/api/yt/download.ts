import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { apiError, jsonResponse, requireKey, vidkraken } from "@/lib/vidkraken.server";
import { VIDEO_FORMATS, isValidRange, isYouTubeVideoUrl } from "@/lib/yt-validate";

const Body = z.object({
  url: z.string().max(300),
  format: z.enum(VIDEO_FORMATS),
  startTime: z.number().optional(),
  endTime: z.number().optional(),
});

// Starts a download job on VidKraken with the visitor's own key.
export const Route = createFileRoute("/api/yt/download")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = requireKey(request);
        if ("response" in auth) return auth.response;
        let raw: unknown;
        try {
          raw = await request.json();
        } catch {
          return apiError("Invalid request.", "INVALID_REQUEST", 400);
        }
        const parsed = Body.safeParse(raw);
        if (!parsed.success) return apiError("Invalid request.", "INVALID_REQUEST", 400);
        const { url, format, startTime, endTime } = parsed.data;
        if (!isYouTubeVideoUrl(url)) {
          return apiError("That is not a link to one YouTube video.", "INVALID_REQUEST", 400);
        }
        if (!isValidRange(startTime, endTime)) {
          return apiError("The clip range is not valid.", "INVALID_REQUEST", 400);
        }
        const body: Record<string, unknown> = { url, format };
        if (startTime !== undefined) body["startTime"] = startTime;
        if (endTime !== undefined) body["endTime"] = endTime;
        const out = await vidkraken("/download", auth.key, { method: "POST", body });
        return jsonResponse(out.data, out.status);
      },
    },
  },
});
