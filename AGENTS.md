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

## Architecture

- Keep the app on TanStack Start: public SSR routes live at the top level, customer routes sit under `_authenticated`, and admin routes add a verified role gate.
- Put privileged operations in `src/lib/*.functions.ts` and helpers in `*.server.ts`; every admin action re-checks `has_role` before using the privileged client.
- Store money as integer pesewas and convert to GHS only for display; all wallet movements go through atomic database functions with unique references.
- Use the official DataMart GH developer API through server-only credentials; map network IDs and capacity units explicitly, send stable idempotency keys, and read order status back before declaring delivery complete.
- Treat https://mydatalinkgh.vercel.app as the fixed production origin and Vercel as the production host; keep preview-only hosts out of production callbacks and public URLs so deployments do not send customers to temporary addresses.
- Part 4 extends existing support tables and website settings, stores ads in a private bucket and uses native Supabase Auth passkeys (no service-role session minting or duplicate credential store); new admin operations revalidate the active role/session and configured MFA because privileges must never come from browser state.
