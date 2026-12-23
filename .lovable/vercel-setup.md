# Vercel production setup and verification

Official address: https://mydatalinkgh.vercel.app/

## Confirmed investigation

- The supplied Vercel address serves another DataLink GH application: its homepage heading is “Data bundles that land in minutes, not hours.” and its routes include `/buy-data`, `/cart`, and `/register`.
- This project’s homepage says “Stay connected. Pay less for data.” and uses `/marketplace` and `/SignUp`. Do not replace another repository or connect its database without confirming the intended Vercel project.
- The live Vercel homepage loaded and refreshed during this check; its Telecel selector worked. The browser reported React hydration error 418. The reported “Unable to load this page” was not reproduced on that homepage. Its deployment logs and source repository are needed to identify the original failure.
- This project’s Lovable Cloud database and auth are reachable. Its catalogue contains three active networks and 25 active bundles; public catalogue policies are present. No data or roles were modified.
- This project’s public server client previously required unprefixed runtime variables even if the public Vite values were configured. It now accepts the same public configuration as a fallback; privileged and authenticated generated clients still require their documented server environment.

## Git and Vercel settings

1. In Lovable, open Project settings → Git and confirm this project has a synced repository. The agent cannot inspect the Git-sync card or connect it for you.
2. In Vercel, open the project serving `mydatalinkgh.vercel.app`, then Settings → Git. Select this project’s synced repository and its synced production branch. Do not select an older DataLink GH or DigitalHubGH repository.
3. Use TanStack Start (not a static Vite SPA), Node.js 22, the repository root, `bun install --frozen-lockfile`, and `bun run build`. Leave the Output Directory override unset. Nitro emits Vercel Functions and static assets. Do not add SPA rewrites or an `index.html` fallback.
4. Under Settings → Environment Variables, add both `VITE_SUPABASE_URL` and `SUPABASE_URL` with this project’s public backend address, and both `VITE_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_PUBLISHABLE_KEY` with its publishable key. Use the existing integration values, not another project's values. Never put private keys in a VITE-prefixed variable.
5. Redeploy the latest synced commit after changing settings or environment variables.

## Private server configuration blocker

The unchanged wallet, checkout, support and administrator operations use the managed privileged client and require `SUPABASE_SERVICE_ROLE_KEY`. This value and the database password are unavailable to the owner in Lovable Cloud; do not ask the owner to retrieve them or put them in a file. The existing Paystack connection also uses managed `LOVABLE_API_KEY` and `PAYSTACK_CONNECTION_KEY`, not the business’s raw Paystack key. These credentials are not automatically transferred to Vercel through Git sync. A safe supported runtime-provisioning path has not been verified in this conversation. Do not describe the complete app as deployed until these server operations have been exercised on Vercel. Do not bypass authorization, broaden policies, or replace atomic wallet functions to work around this blocker.

The user-supplied DataMart credentials also need to be configured privately on Vercel using the original provider values: `DATAMART_API_KEY`, `DATAMART_API_SECRET`, and `DATAMART_WEBHOOK_SECRET`. Never display or export stored secret values.

## Authentication settings

In Lovable More → Users → Settings → Advanced:

- Site URL: `https://mydatalinkgh.vercel.app`
- Add Redirect URLs: `https://mydatalinkgh.vercel.app/**`
- Preserve the existing Lovable preview entries.

The Vercel origin was absent from the verified allow-list. Signup confirmation and email-login code already return to the same-origin `/auth/callback`; recovery returns to `/reset-password`; Google uses the managed Lovable sign-in helper with the visitor’s origin. These flows need an existing real account and its email inbox for production verification. No fake accounts were created.

## Payment and provider receivers

- Paystack currently has only the stable development receiver registered. After the correct production code and credentials are deployed, register `https://mydatalinkgh.vercel.app/api/public/paystack-webhook` for `charge.success` and `refund.processed`, preserving the existing receiver until the new one is verified.
- Configure DataMart GH to call `https://mydatalinkgh.vercel.app/api/public/provider-webhook` with the matching original webhook secret after that receiver is deployed.
- Commerce remains paused in the existing database. Do not enable purchases or spend money merely to test deployment.

## Checked here

Local homepage and refresh, all three network pages, marketplace, a bundle page, account screens, mobile navigation, and canonical domain were browser-checked. The actual Vercel homepage, network selector and refresh were checked, but belong to the other application. All 12 tests passed. An isolated production build successfully emitted `.vercel/output` with its server function and static assets. The built Vercel server was exercised directly against the real public catalogue with unprefixed public runtime variables absent: homepage, marketplace, MTN page and sitemap returned the correct content after same-site search-default redirects. This is a local test of Vercel output, not a deployment to the actual domain. Email verification, recovery emails, real sign-in, signed-in wallet/orders, admin, live Paystack verification, delivery and refunds remain unverified on Vercel.
