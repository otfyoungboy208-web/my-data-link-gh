# My Data Link GH launch checklist

- The storefront, account screens, customer dashboard and administrator controls use this project's independent Lovable Cloud records.
- DataMart GH credentials, balance, packages and live tracker passed non-charging checks. The provider wallet held GH₵0.30 during verification; customer commerce remains paused in commerce_configuration until it is funded and activated from the admin provider page.
- The adapter uses the official developer API: X-API-Key, optional X-API-Secret, X-Idempotency-Key, YELLO/TELECEL/AT_PREMIUM and capacity in GB. Purchase completion is checked through order-status; signed webhooks trigger a read-back. No live purchase, cancellation, bulk order or refund has been exercised because the wallet is unfunded.
- The chosen verified admin account was used successfully to check all customer and admin pages.
- Seed bundle prices, validity and delivery estimates were reference-derived or written for this project; the owner must confirm the real catalogue and operational commitments.
- Terms and privacy copy are drafts requiring the owner's legal/business review. Real contact phone, support address, company identity and retention period have not been supplied.
- Verify a real GHS Paystack transaction, duplicate verification, wallet credit, direct order, failed delivery and refund after provider activation. No real money was spent during automated checks.
- Paystack webhook registration uses the stable development receiver. Add the published receiver after publishing. Custom domains must be added to allowed payment return hosts.
- Production hosting is Vercel at https://mydatalinkgh.vercel.app. The full-stack Nitro Vercel preset and Node.js 22 are configured; see vercel-setup.md for Git sync, environment and managed credential blockers. The supplied domain currently serves another application; production deployment of this project is not yet verified.
- Confirm backup/export settings in Lovable Cloud before launch. No scheduled backup job or backend rate limiter was invented.

- Configure the DataMart webhook receiver in its API documentation page using the stable development URL. The supplied webhook secret is saved, but registration in DataMart was not independently confirmed.
- Contact submission and owner notification were verified. Messages are stored in contact_submissions and shown in admin Contact messages. Owner notification goes to the owner’s Lovable sign-in address, not a custom-domain mailbox, and is subject to hourly limits.
