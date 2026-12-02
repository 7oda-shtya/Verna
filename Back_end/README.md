# Verna backend operations

## Deployment configuration

Copy `.env.example` and configure the required production secrets, including `DATABASE_URL`, `JWT_SECRET`, `WHATSAPP_QR_KEY`, and `CLOUDINARY_URL`. Set `WHATSAPP_AUTH_DIR` to a persistent writable directory when the default is unsuitable. On Azure App Service, WhatsApp session files default to `/home/whatsapp_auth`; elsewhere they default to `./auth_info_baileys`. The `/whatsapp/qr` endpoint requires the shared key as a query parameter (`/whatsapp/qr?key=<WHATSAPP_QR_KEY>`) and returns 404 if the key is missing or incorrect.

The GitHub Actions workflow packages `node_modules` with the deployment artifact, so Azure does not need to rebuild dependencies during deployment. Add the production database connection as the GitHub Actions secret `DATABASE_URL`.

`TRIP_TIMING_SCALE` is for development/testing only. Leave it unset in production.

KYC Cloudinary URLs currently use the non-expiring signed-URL fallback because the account auth-token key is not configured. Do not rely on these URLs expiring after 10 minutes.

## Release checklist

- Run `npx prisma migrate deploy` against the production `DATABASE_URL` before deploying the application. The manual workflow's **Run Prisma migrations** option does this before deployment.
- Turn Azure App Service **Web Sockets** ON and **Always On** ON.
- Scan the WhatsApp QR from `/whatsapp/qr?key=<WHATSAPP_QR_KEY>` to link the production WhatsApp session.
- Run `eas credentials` and confirm FCM V1 service accounts are configured for both the client and driver bundle IDs.
- Build with `eas build --profile client-preview` or `eas build --profile driver-preview`.
- Create an `ADMIN` account and approve a driver.
