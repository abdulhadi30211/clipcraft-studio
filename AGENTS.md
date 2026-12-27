<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- The clipper UI is the single self-contained page `public/clipper/index.html` (vanilla JS in one IIFE); `/` only redirects to it. Change the tool there, not in React. Why: it was imported as a 12k-line single-file app and stays that way.
- YouTube downloads never use a site-owned key: the visitor's own VidKraken key arrives per request in the `Authorization` header of `/api/yt/*` and is never stored server-side. Why: each visitor brings their own key.
- `/api/yt/file` fetches only the file address VidKraken reports for the caller's job, never a caller-supplied URL. Why: prevents the route being used as an open proxy.
- yt-dlp cannot run on the app's server (Workers runtime); it runs only in the visitor's local helper `public/clipper/clipzylo-ytdlp-helper.py`, which mirrors the start/status/file shape of `/api/yt/*`.
- Clipper wording is bilingual: messages built in code use `tx(english, romanUrdu)`, and fixed page text is English in the HTML with its Roman Urdu twin in `UI_TEXT_PAIRS` / `UI_ATTR_PAIRS` (page order). Why: English mode must contain no Roman Urdu, and the language switch must keep working.
