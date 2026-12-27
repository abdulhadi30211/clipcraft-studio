import { createFileRoute } from "@tanstack/react-router";
import { apiError, requireKey, vidkraken } from "@/lib/vidkraken.server";
import { isAllowedDownloadUrl, isJobId } from "@/lib/yt-validate";

// Streams the finished file of the caller's own job to the browser. The file
// address is always looked up from the job, never taken from the caller.
export const Route = createFileRoute("/api/yt/file")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = requireKey(request);
        if ("response" in auth) return auth.response;
        const jobId = new URL(request.url).searchParams.get("jobId") ?? "";
        if (!isJobId(jobId)) return apiError("Invalid job.", "INVALID_REQUEST", 400);
        const job = await vidkraken(`/download/${jobId}`, auth.key);
        if (job.status !== 200) {
          return new Response(JSON.stringify(job.data), {
            status: job.status,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          });
        }
        const downloadUrl = job.data["downloadUrl"];
        if (job.data["status"] !== "COMPLETED" || typeof downloadUrl !== "string") {
          return apiError("The video is not ready yet.", "NOT_READY", 409);
        }
        if (!isAllowedDownloadUrl(downloadUrl)) {
          return apiError("The download service returned an unexpected file address.", "UPSTREAM_ERROR", 502);
        }
        let upstream: Response;
        try {
          upstream = await fetch(downloadUrl, { signal: request.signal });
        } catch (err) {
          console.error("vidkraken file fetch failed", err);
          return apiError("The video file could not be fetched.", "UPSTREAM_UNREACHABLE", 502);
        }
        if (!upstream.ok || !upstream.body) {
          return apiError(`The video file could not be fetched (${upstream.status}).`, "UPSTREAM_ERROR", 502);
        }
        const headers = new Headers({
          "Content-Type": upstream.headers.get("content-type") ?? "video/mp4",
          "Cache-Control": "no-store",
        });
        const length = upstream.headers.get("content-length");
        if (length) headers.set("Content-Length", length);
        const size = job.data["fileSize"];
        if (typeof size === "number") headers.set("X-File-Size", String(size));
        return new Response(upstream.body, { status: 200, headers });
      },
    },
  },
});
