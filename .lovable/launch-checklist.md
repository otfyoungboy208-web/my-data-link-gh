# My Data Link GH launch checklist

- The storefront, account screens, customer dashboard and administrator controls use this project's independent Lovable Cloud records.
- The data provider is not connected. Live purchases and wallet funding are intentionally paused with `DATA_PROVIDER_READY` until a real provider adapter, credentials, network mappings and bundle identifiers are configured and exercised.
- The generic provider contract in code is not a verified integration with any Ghanaian provider. Replace its request/response mapping from the chosen provider's official API documentation before enabling the flag.
- The supplied admin email gets the administrator role only after email verification. Register and verify that account.
- Seed bundle prices, validity and delivery estimates were reference-derived or written for this project; the owner must confirm the real catalogue and operational commitments.
- Terms and privacy copy are drafts requiring the owner's legal/business review. Real contact phone, support address, company identity and retention period have not been supplied.
- Verify a real GHS Paystack transaction, duplicate verification, wallet credit, direct order, failed delivery and refund after provider activation. No real money was spent during automated checks.
- Paystack webhook registration uses the stable development receiver. Add the published receiver after publishing. Custom domains must be added to allowed payment return hosts.
- The supported hosting target is Lovable's TanStack Start runtime. Netlify deployment has not been configured or verified; a compatible Netlify server deployment would need separate runtime validation, not a static-site upload.
- Confirm backup/export settings in Lovable Cloud before launch. No scheduled backup job or backend rate limiter was invented.
