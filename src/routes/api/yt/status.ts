import { createFileRoute } from "@tanstack/react-router";
import { apiError, jsonResponse, requireKey, vidkraken } from "@/lib/vidkraken.server";
import { isJobId } from "@/lib/yt-validate";

// Reports how far a download job is.
export const Route = createFileRoute("/api/yt/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = requireKey(request);
        if ("response" in auth) return auth.response;
        const jobId = new URL(request.url).searchParams.get("jobId") ?? "";
        if (!isJobId(jobId)) return apiError("Invalid job.", "INVALID_REQUEST", 400);
        const out = await vidkraken(`/download/${jobId}`, auth.key);
        return jsonResponse(out.data, out.status);
      },
    },
  },
});
