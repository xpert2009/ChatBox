# Production setup

## Firebase Web Push and Vercel

1. Open the [Firebase Console](https://console.firebase.google.com/) and select the project used by ChatBox.
2. Select **Project settings** (gear) → **Cloud Messaging** → **Web configuration** → **Web Push certificates**.
3. Select **Generate key pair**. Firebase's [FCM Web setup guide](https://firebase.google.com/docs/cloud-messaging/web/get-started#configure_web_credentials_with_fcm) includes the console screenshots and explains the key.
4. Open [ChatBox's Vercel Environment Variables page](https://vercel.com/10-x4/chatbox-frontend-xpert2009/settings/environment-variables) → **Add New**. See Vercel's [environment-variable guide](https://vercel.com/docs/environment-variables) for dashboard screenshots and environment selection.
5. Add `VITE_FIREBASE_VAPID_KEY` with the generated **public** key. Select **Production** (and **Preview** if push should work on preview deployments), then save.
6. Redeploy the client. Vite embeds `VITE_*` values during the build, so changing a variable does not update an existing deployment.

The app already registers its root `/sw.js`; do not add a competing `firebase-messaging-sw.js`. The browser asks for notification permission after sign-in when notifications are enabled and this key is configured. Never put Firebase Admin credentials in a `VITE_*` variable.

### Where the other values come from

- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, and `VITE_FIREBASE_APP_ID`: Firebase Console → **Project settings** → **General** → **Your apps** → select the Web app config.
- `VITE_API_URL`: deployed API **origin**, with no `/api` suffix (the client adds `/api/...` to request paths). This same base is used to derive the Socket.IO origin; the current client does not read `VITE_SOCKET_URL`.
- The current client does not read `VITE_CLOUDINARY_CLOUD_NAME`; Cloudinary credentials are server-side (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`).
- Server Firebase Admin uses separate `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` variables, not a single `FIREBASE_ADMIN_CREDENTIALS` variable. Obtain a service account from Firebase Console → **Project settings** → **Service accounts**. Keep the private key only in the backend host's secret settings.

## Sentry error monitoring

1. Create an account at [Sentry](https://sentry.io/signup/).
2. Create one **React** project for the client and one **Node.js** project for the Express server. Sentry's [React/Vite guide](https://docs.sentry.io/platforms/javascript/guides/react/) and [Express guide](https://docs.sentry.io/platforms/javascript/guides/express/) show the project setup screens.
3. Copy each project's DSN from its Sentry project settings.
4. Add the client DSN as `VITE_SENTRY_DSN` in Vercel's **Production** environment (and **Preview**, if desired). Add the server DSN as `SENTRY_DSN` in the backend host's environment settings.
5. Redeploy/restart both applications. Sentry is disabled when its DSN is blank; the client and server configurations do not send default PII.

Do not commit either DSN to `.env` files. Use `client/.env.example` and `server/.env.example` only as variable-name templates.
