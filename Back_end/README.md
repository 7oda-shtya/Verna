# Verna backend operations

## Deployment configuration

Copy `.env.example` and configure the required production secrets, including `DATABASE_URL`, `JWT_SECRET`, `WHATSAPP_QR_KEY`, and `CLOUDINARY_URL`. Set `WHATSAPP_AUTH_DIR` to a persistent writable directory when the default is unsuitable. On Azure App Service, WhatsApp session files default to `/home/whatsapp_auth`; elsewhere they default to `./auth_info_baileys`. The `/whatsapp/qr` endpoint requires the shared key as a query parameter (`/whatsapp/qr?key=<WHATSAPP_QR_KEY>`) and returns 404 if the key is missing or incorrect.

The GitHub Actions workflow packages `node_modules` with the deployment artifact, so Azure does not need to rebuild dependencies during deployment. Add the production database connection as the GitHub Actions secret `DATABASE_URL`.

`TRIP_TIMING_SCALE` is for development/testing only. Leave it unset in production.

Trip expiration and reminder timers currently run in the application process. This supports a
single backend instance only; running multiple instances can duplicate timer notifications and
leave timer ownership dependent on which process handled a request. To scale horizontally, move
delayed trip jobs to a durable shared job queue (for example, enqueue/cancel jobs when trip state
changes, and have workers claim due jobs with guarded database transitions) instead of relying on
the in-process timers and hourly rehydration.

KYC Cloudinary URLs currently use the non-expiring signed-URL fallback because the account auth-token key is not configured. Do not rely on these URLs expiring after 10 minutes.

## Release checklist

- **Database migrations first:** Before deploying any code that uses new columns, run the following against the production `DATABASE_URL`:
  ```bash
  npx prisma migrate status   # verify pending migrations
  npx prisma migrate deploy   # apply all pending migrations
  ```
  The migration `20261210100000_add_trip_accepted_at` adds two columns that the application requires:
  - `Trip.acceptedAt` — records when a client accepted a driver offer (used for cancellation penalty logic)
  - `Trip.vehicleCategory` — stores the vehicle category requested for the trip

  Deploying application code before running this migration will cause startup warnings and runtime errors on those fields.

- Turn Azure App Service **Web Sockets** ON and **Always On** ON.
- Scan the WhatsApp QR from `/whatsapp/qr?key=<WHATSAPP_QR_KEY>` to link the production WhatsApp session.
- Run `eas credentials` and confirm FCM V1 service accounts are configured for both the client and driver bundle IDs.
- Build with `eas build --profile client-preview` or `eas build --profile driver-preview`.
- Create an `ADMIN` account and approve a driver.
- Verify `GET /health` returns `{ "status": "ok", "migrations": "ok" }` after deployment. If `migrations` is `"pending"`, the migration above was not applied — check Azure logs for the `[startup] Pending Prisma migrations` message.
