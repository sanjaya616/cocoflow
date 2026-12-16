# Cocoflow Firebase deployment preparation

This archive is a Vite/React frontend plus an Express API, WebSocket endpoint, SQLite-backed operator/history store, and browser Web Serial client. Hosting alone cannot run the server. `firebase.json` routes the site through Firebase Hosting to a Cloud Run service; `Dockerfile` builds the existing Node application for Cloud Run. The server now listens on Cloud Run's `PORT` environment variable.

## Before production deployment

- Cloud Run requires a Cloud Billing account / Firebase Blaze plan. Do not enable it until the account owner approves billing.
- The current `server/db.ts` uses local SQLite. Cloud Run's container filesystem is not durable, so operator accounts, settings, and history can disappear when an instance is replaced. Migrate the database to Firestore or a durable Cloud SQL service before calling this production-ready.
- The physical ESP32 is controlled by Web Serial from Chrome/Edge on the computer that is connected to the board. Hosting the dashboard does not create a remote connection to the ESP32. Add an ESP32 Wi-Fi/Firebase transport or a local gateway if remote machine control is needed.
- The app's Gemini recipe helper needs a server-side `GEMINI_API_KEY`; store it as a Cloud Run secret, never in frontend Firebase configuration.
- Add deployment project ID to `.firebaserc` after the Firebase project is created. Avoid committing `.env` or service-account keys.

The proposed Cloud Run region is `asia-southeast1`. Hosting rewrites can route dynamic/API traffic to Cloud Run in supported regions; confirm final region and billing before deployment.
