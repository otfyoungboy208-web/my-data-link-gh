# Part 4 integration

Do not merge or deploy this branch to Production without the owner's authorization.

## Existing project only

This branch extends `otfyoungboy208-web/my-data-link-gh`, based on `e7652f3`. It does not create a replacement app, repository or Supabase project. No payment, wallet, checkout, provider delivery or fee code is changed.

The live database was not connected to this account. The repository's existing migrations were inspected and applied to a private PostgreSQL 16 database, then Part 4 was applied twice and its grants/RLS/cascades/tracking were tested. This does **not** establish the live database's current state. Before applying anything live, the person with database access must inspect existing tables, columns, indexes and policies for equivalent features added by another developer. Do not blindly apply over another account's changes.

## Database file

`001_ads_passkeys_support_chat.sql` is additive and repeatable. Run it in a transaction against the **existing** database after checking for conflicts:

- `advertisements`: title, description, private storage path, destination, allowed placements, activation and date range.
- `advertisement_stats`: daily approximate views/clicks with atomic increments.
- `support_chat_guests`: server-only SHA-256 access-token hashes, linked to existing support tickets.
- Existing `support_tickets`: `channel`, `guest_name`, read timestamps and latest-message time. Existing rows default to the original ticket channel.
- Existing `support_messages`: reused unchanged; added to the existing Realtime publication if available.
- Existing `website_settings`: reused for the support team's latest online heartbeat. Footer settings are untouched.
- Passkeys use **native Supabase Auth**, not duplicate credentials/challenge tables.

## Storage

The first image upload creates the private `advertisements` bucket through the Storage API, if absent. JPG/PNG/WebP only, 2 MB maximum, with server-side signature checks. Images are served using temporary signed URLs. Direct anonymous bucket access is not enabled. Admin save/delete operations re-check the authenticated administrator on the server. Failed database saves clean up newly uploaded images.

## Existing environment

Use the existing `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and corresponding public `VITE_SUPABASE_*` values. Never put a private key in a `VITE_*` variable.

- `PASSKEY_ALLOWED_ORIGINS`: optional comma-separated exact HTTPS origins for approved alternate sites/previews. Production is already allowed. Vercel's current deployment/branch URLs are allowed when present. This setting **does not** configure Supabase Auth: its native WebAuthn relying party and allowed origins must also match. No wildcard origins or third-party identity service are introduced.
- Native Auth must expose `/auth/v1/passkeys/*`. The installed SDK supports it, but this account's read-only probe of the existing service returned 403, so availability/configuration could not be confirmed. Unsupported services show a clear fallback; password sign-in is unchanged. Do not claim passkeys are live until a real enrollment/sign-in has been checked there.
- Supabase Realtime must be available for signed-in message subscriptions. Every customer and guest also has a short polling fallback. Guests never join a public channel containing chat messages.
- `LOVABLE_API_KEY` is optional for the existing owner-email notifier. Chat persists and the inbox works if email notices fail; real email delivery was not checked.

## Security/recovery

Native Auth verifies passkey challenges, origins, relying parties, credentials and signatures and issues sessions itself. No service-role magic links or synthetic sessions are used. Biometric data stays with the device. The app re-checks administrator role, active account, validated user session and configured MFA before Part 4 administration. Passkeys remain optional; existing password sign-in and password-reset routes remain the fallback. Physical Face ID/Touch ID/Windows Hello and real email recovery still need checks on the connected environment.

Guests receive a random 256-bit access token; only its hash is stored server-side. The browser stores that token to reopen the conversation. An account conversation requires the matching authenticated account, not a client-provided user ID. A guest token cannot access an account conversation. New chat endpoints never return credential hashes or other people's messages. Guests can lose access if browser storage is cleared; administrators retain the conversation.

## Behaviour/limits

- A slot shows the newest live ad chosen for that placement, not every ad at once. Dates are checked on server fetch and refresh every 30 seconds while the page is open. Expiry is exclusive. Payment return pages show no ads.
- Counts are approximate, not audited billing figures: one in-view impression per ad/placement/tab session, clicks per tap. Bots, repeated requests and lost network calls can affect counts. No third-party tracking scripts are used.
- Support online status means an administrator recently had the inbox open, not guaranteed staffing or response time.
- The inbox shows the latest 100 conversations per status view; each conversation loads the latest 500 messages. Older messages remain stored but are not paginated in this version. Existing tickets stay available through the shared inbox and customer ticket screens. The Ticket records link retains the original paginated admin table, filtering and all four ticket-status controls.
- No real customer data, payments or providers were used in the tests.

## Checks recorded

- Type check and app build passed.
- Existing suite plus 11 Part 4 rule tests: 81 tests passed.
- Private PostgreSQL: existing migrations plus Part 4 twice; grants/RLS, guest-token isolation, FK cascades and ad tracking/schedule checks passed.
- Private browser: guest and signed-in chat start/send, admin reply, refresh history, resolve/reopen, guest-token denial, other-customer isolation, ad create/image upload/preview/edit/delete/on/off/dates/views/clicks, mobile overflow, admin sign-out and Back/access protection passed.
- Virtual WebAuthn authenticator against the private native-API stand-in (actual cryptographic verifier): registration, authentication, replay rejection, removal, removed-key denial and password fallback passed. This is not a test of the real hosted Auth service or a physical biometric device.
- Live database, real passkey service, Realtime delivery, email recovery/notification delivery and physical-device biometrics remain unverified. Production was not deployed.
