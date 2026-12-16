# Booking operations

Source changes are unverified. Slots pin Stripe payments 0.7.0, records-calendar 0.4.0, google-calendar 0.5.0 and gift-cards 0.6.0 with gift-cards-class 1.5.0.

## Hosted setup

- Netlify and Vercel select PostgreSQL for capacity, booking records, request outcomes and simulated payments.
- Hosted state uses `postgres-state` 0.2.0 and its `shared` profile.
- Set `CLOD_POSTGRES_URL` to an encrypted PostgreSQL connection and `BOOKING_ORGANISATION_ID` to a stable, shop-specific identifier. Every worker must use the same values.
- Organisation and installation identifiers are 1 to 100 characters. Set `BOOKING_INSTALLATION_ID` for each hosted or PostgreSQL installation, and a distinct `BOOKING_PREVIEW_INSTALLATION_ID` for each preview. Standard provider previews are detected automatically; other preview hosts set `BOOKING_PREVIEW=1`. Preview and production scopes are separate.
- Provider deployment identifiers additionally separate preview storage. Production scope remains stable across deployments.
- PostgreSQL requires `sslmode=verify-full`; certificate and hostname verification cannot be disabled. The provider owns the shared pool.
- Keep `MONGODB_URI` configured for the other installed record-owning features.
- Both calendar providers retain deletion markers in their configured records collection. Live Google writes require that shared records connection.
- Configure the payment provider, signed completion webhook, mail provider and public site address.
- Payment slots configure only currency. Stripe reads the environment names selected by `secretKeyVariable`, `webhookSecretVariable` and `publishableKeyVariable`, defaulting to `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_PUBLISHABLE_KEY`. Credentials stay outside recipe answers and snapshots.
- Set a random `BOOKING_RECOVERY_SECRET` of at least 32 characters on the server and scheduler.
- Vercel defaults to an external scheduler calling `/api/internal/booking-recovery` every five minutes with `Authorization: Bearer <secret>`. The default `vercel.json` contains no schedule.
- Netlify includes a five-minute scheduled function for production. Previews require an external scheduler targeting their own deployment address. Own hardware can schedule `npm run booking:recover` against the running server.

### External scheduler

Configure a five-minute interval and keep credentials in the scheduler's secret storage. Set `BOOKING_RECOVERY_URL` to the deployment's full recovery endpoint, including `/api/internal/booking-recovery`, and run:

```sh
curl --fail-with-body --silent --show-error --max-time 55 --request POST \
  --header "Authorization: Bearer ${BOOKING_RECOVERY_SECRET}" \
  "${BOOKING_RECOVERY_URL}"
```

Give each preview its own target address and scope. The scheduler must be able to reach any deployment-protected endpoint.

### Optional Vercel schedule

On a paid Vercel plan supporting five-minute schedules, explicitly merge `crons` from `vercel.recovery.example.json` into `vercel.json`, preserving other settings. Set `CRON_SECRET` to the same value as `BOOKING_RECOVERY_SECRET` and disable the external schedule for that deployment.

Vercel Hobby permits daily schedules only and rejects more frequent expressions during deployment: https://vercel.com/docs/cron-jobs/usage-and-pricing.

## Preview isolation

Provider preview contexts and `BOOKING_PREVIEW=1` force simulated payments, mail, Google Calendar and object storage, regardless of the installed live setting. Geocoding is disabled. Local file providers use a preview-specific directory. The records calendar uses the isolated preview records store.

Previews refuse startup or records access without:

- The MongoDB records provider and a dedicated authenticated `PREVIEW_RECORDS_URI`, with a database user restricted to preview data. Production credentials must not be inherited or reused.
- A distinct `PREVIEW_RECORDS_DATABASE` for each preview, starting with `preview-` and containing only lowercase letters, digits and hyphens, at most 63 characters. It must differ from the installed production database.
- `BOOKING_ORGANISATION_ID` and a distinct `BOOKING_PREVIEW_INSTALLATION_ID`, each at most 100 characters, plus the certificate-verified PostgreSQL configuration required for booking.
- An isolated HTTPS `PREVIEW_SITE_ADDRESS` when the provider supplies neither `DEPLOY_URL` nor `VERCEL_URL`. Recovery schedules target that preview origin and use its recovery secret.

The records adapter uses only the explicit preview connection and database; it never falls back to the production connection. Configure database permissions separately; no provider access was used to verify them.

## Requests

Booking creation requires a stable `Idempotency-Key` header. Retry the same fields with the same identifier after an unknown outcome. A changed request or a definitive refusal requires a new identifier. The provided clients retain identifiers.

Payment and refund intents retain their original key, canonical request time and fields before submission. Unknown creation remains pending; requests older than 23 hours and conflicting keys require reconciliation. Recovery checks authoritative payment and refund status, capacity transitions and notices. Native expiry requests cancellation before releasing capacity. Notice delivery is at least once.

A null lookup is not proof of absence. Hosted expiry waits for an authoritative terminal status; native cancellation must report `cancelled`.

Checkout and capacity share a stored deadline at least 31 minutes after the original request time. First submission requires 30 minutes remaining; retries retain the stored deadline.

Native hand-off secrets are returned only to the requesting client, not stored in booking outcomes. A repeat hand-off uses the original request and requires a matching payment identifier.

Gift-card purchases also require `Idempotency-Key`. Their provider intents and secret-free outcomes live in the shared records provider; the same scheduler resumes creation and reads authoritative hosted/native status. Browser gift requests retain their identifier after unknown outcomes.

Late gift-card consumption records an organisation-scoped request identifier before calling the shared service. Recovery reuses it; legacy pending consumption without an identifier requires reconciliation. Records backups must retain gift-card receipts and `giftCardConsumptionRequests` bindings.

Calendar creation retains its original reference, provider event reference and canonical request before effects. Only an active result permits booking confirmation. Unknown results reuse that request; conflicting or deleted results require reconciliation. Cancellation retries deletion of the recorded reference, including when a creation reply was lost.

A deleted creation result also queues deletion. Only `deleteEvent` returning true clears that pending work; it never authorizes fresh creation.

## Storage transfer

Pause all booking writers and schedulers with `BOOKING_MAINTENANCE=1`.

- `npm run booking:transfer -- export FILE`
- `npm run booking:transfer -- import FILE`
- `npm run booking:transfer -- import-legacy-records`

Imports require empty namespaces and the same storage scope. Namespace imports are not one atomic transaction. Snapshots contain personal data and are private; transfers reject native payment secrets. Resolve legacy pending payments before copying old records, and retain the matching capacity snapshot.

## Native applications

Enable `nativeApps`, provide the owner's application identifiers and set the HTTPS server address. The applications use browser checkout. Signing credentials, dependency-lock preparation and signed release builds require separate setup; none has been exercised for these changes.
