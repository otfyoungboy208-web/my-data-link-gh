# Private Part 4 checks

These scripts use fixture accounts and an API stand-in. **Never point them at the live customer database.** They are supplementary browser checks, not proof of the deployed Supabase service's behaviour.

Run from the repository root with dependencies installed:

1. Run `python3 scripts/part4-test/mock.py` (port 54400).
2. Start Vite on port 8091 with `SUPABASE_URL` and `VITE_SUPABASE_URL` set to `http://localhost:54400`, both public keys set to `test-only-public-key`, and the service key set to `test-only-service-key`. These are fixture strings, not credentials.
3. Run `python3 scripts/part4-test/customer-check.py`. It checks the unavailable-passkey fallback, so run this **before** the native stand-in.
4. Run `bun scripts/part4-test/native.mjs` (port 54500) and `python3 scripts/part4-test/passkey-check.py`. Chromium's virtual authenticator performs real WebAuthn; the stand-in verifies the signatures using SimpleWebAuthn.
5. Run `python3 scripts/part4-test/extra-check.py` for image/schedule/tracking/privacy checks.

Python Playwright and its Chromium browser are needed. The scripts write temporary files under `/tmp/mdltest` (create that directory and its `shots` subfolder first). They do not write customer data or make payments.

`database-assert.sql` is for a private PostgreSQL database loaded with the existing migrations and Part 4. It inserts private test advertisements/guest tickets, verifies access controls and cascades. Do not run it on the real database.

Normal rule/regression suite: `bun run test -- --maxWorkers=2`.
