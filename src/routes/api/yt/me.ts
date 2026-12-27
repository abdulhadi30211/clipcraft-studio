import { createFileRoute } from "@tanstack/react-router";
import { jsonResponse, requireKey, vidkraken } from "@/lib/vidkraken.server";

// Checks a key and returns only the plan and what is left on it.
export const Route = createFileRoute("/api/yt/me")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = requireKey(request);
        if ("response" in auth) return auth.response;
        const out = await vidkraken("/me", auth.key);
        if (out.status !== 200) return jsonResponse(out.data, out.status);
        const plan = out.data["plan"] as { id?: unknown } | undefined;
        const balances = (out.data["balances"] ?? {}) as Record<string, unknown>;
        return jsonResponse({
          plan: typeof plan?.id === "string" ? plan.id : "unknown",
          downloads: balances["download_count"] ?? null,
          bandwidthMb: balances["bandwidth_mb"] ?? null,
        });
      },
    },
  },
});
