# Dream Chat

Dream Chat is a responsive messaging app built with React, Vite, Tailwind CSS, Express, MongoDB, Firebase Google sign-in, Socket.IO, and Cloudinary.

## What works

- Google sign-in exchanged for a signed API session; users receive a unique username they can change.
- User search, profile editing, private conversations, text and file messages, replies, unread counts, and read receipts. Individual messages cannot be deleted; account deletion removes the user's messages.
- Live message delivery, typing indicators, and online presence through authenticated Socket.IO connections.
- Group creation and messaging, text and media statuses that expire after 24 hours, and a responsive dark interface.
- Privacy controls, account deletion, authenticated call-history records, optional Firebase web push, and an installable PWA.

This is not a feature-complete WhatsApp replacement. Real-time voice/video call UI and WebRTC transport, full group administration, contact/camera sharing, and automatic status progression are not implemented. Call history records server call events only. Browser push needs a Firebase Web Push VAPID key and server Firebase Admin credentials. Messages are stored by the server in MongoDB and uploaded media is stored by Cloudinary; neither messages nor media are end-to-end encrypted.

## Requirements

- Node.js 20.19+ or 22.12+
- MongoDB (local or Atlas)
- A Firebase project with Google Authentication enabled
- Cloudinary account for file attachments

## Local setup

1. Copy `client/.env.example` to `client/.env` and add the Firebase web app configuration and API URL.
2. Copy `server/.env.example` to `server/.env`. Set MongoDB connection details, a random JWT secret of at least 32 characters, Firebase Admin service-account values, and Cloudinary credentials.
3. In the Firebase console, enable Google as a sign-in provider and add `localhost` to Authorized domains.
4. Install and start each app in separate terminals:

   ```powershell
   cd server
   npm install
   npm run dev
   ```

   ```powershell
   cd client
   npm install
   npm run dev
   ```

5. Open the Vite URL (normally `http://localhost:5173`). Check `/api/health` for API liveness and `/api/ready` for MongoDB readiness.

For `FIREBASE_PRIVATE_KEY`, preserve the service account key's newline escapes (`\n`) in the environment value. Never commit `.env` files.

## Smoke test

Run `npm --prefix server run smoke` from the project root to exercise the API liveness/readiness endpoints, reject an oversized upload, and verify an unauthenticated protected route. The test uses mocked readiness and upload authentication, and does not require MongoDB, Firebase, or Cloudinary credentials.

## Deployment notes

- Deploy `server/` as a Node web service and `client/` as a static Vite site.
- Set `CLIENT_URL` to the deployed client origin and `VITE_API_URL` to the server origin.
- Set every required server/client variable in the hosting provider's secret/environment settings; do not put server secrets in Vite variables.
- Add the deployed client domain to Firebase Authorized domains.
- Use HTTPS for deployed sites.
- Configure the platform health-check URL as `/api/health` (liveness); use `/api/ready` for database readiness monitoring.
- Follow [production setup](./docs/production-setup.md) for Firebase Web Push, Vercel variables, and Sentry.

## Project layout

- `client/` — React app and responsive UI
- `server/` — Express API, MongoDB models, authentication, and Socket.IO messaging/presence
