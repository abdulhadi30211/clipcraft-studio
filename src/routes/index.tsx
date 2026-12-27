import { createFileRoute, redirect } from "@tanstack/react-router";

const CLIPPER = "/clipper/index.html";

// The clipper is one self-contained page in public/clipper; the home address opens it.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ClipZylo — Free AI Video Clipper with YouTube link support" },
      {
        name: "description",
        content:
          "Paste a YouTube link or drop a video, and turn it into a captioned vertical clip for Shorts, Reels and TikTok.",
      },
      { property: "og:title", content: "ClipZylo — Free AI Video Clipper" },
      {
        property: "og:description",
        content: "Paste a YouTube link or drop a video and get a ready-to-post vertical clip.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ href: CLIPPER, reloadDocument: true });
  },
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <a href={CLIPPER} className="text-lg font-semibold text-primary underline">
        Open ClipZylo
      </a>
    </main>
  );
}
