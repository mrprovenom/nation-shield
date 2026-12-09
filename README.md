# NationShield

Responsive community safety reporting prototype. It turns voice, text, and image submissions into a cautious, structured report for human review. It is not an emergency dispatch system, identity tool, or operational decision system.

## Run locally

1. Install Node.js 22 or later.
2. In this folder, run `npm install`.
3. Run `npm run dev` for the front-end demo. Reports are kept in browser memory; Gemini is optional.
4. After revoking any key previously shared in chat, run `npm run configure-gemini` in a local terminal and enter a new key at the hidden prompt. This updates the Git-ignored `.env` file without echoing the key. Then run `npm run build` and `npm start` to use the Gemini-backed server.

### Windows PowerShell

PowerShell may block the `npm.ps1` shim due to its execution policy. Use the `.cmd` launcher instead: `npm.cmd install`, `npm.cmd run configure-gemini`, `npm.cmd run build`, and `npm.cmd start`. This does not require changing PowerShell's execution policy.

The API key is read only by the server. Never add a real key to frontend source, commit it, or paste it into chat. `.env.example` contains placeholders only. The local `.env` file is plaintext on disk, so use it only on a trusted development machine. Gemini structures text and media, assesses visible image/audio quality, transcribes intelligible speech, and preserves uncertain details for a human reviewer. Use Google Secret Manager for Cloud Run.

## Tests and continuous integration

Run `npm test` to exercise the API health, security headers, empty and oversized report validation, unsupported media rejection, and upload size limits. Tests use a local placeholder key and do not call Gemini.

## Deploy to Cloud Run

1. Sign in on this computer with `gcloud auth login` and choose the Google Cloud project that has billing enabled.
2. Run `npm.cmd run deploy:cloud-run -- --project YOUR_PROJECT_ID` in PowerShell (or `npm run deploy:cloud-run -- --project YOUR_PROJECT_ID` elsewhere).

The helper enables the required APIs, stores the local Gemini key in Secret Manager through standard input, grants a dedicated runtime service account access to that secret, builds from this folder, and deploys a public Cloud Run demo in `asia-south1`. It never places the key in command arguments or prints it. Pass `--region REGION` to use another region. The project must allow API enablement, Cloud Build, service account creation, Secret Manager IAM changes, and Cloud Run deployment.

The public prototype has no reviewer sign-in and stores reports only in the current browser session. Use fictional data for judging; do not treat the public demo as a private reporting service. The app limits AI processing per IP and per running instance, but those in-memory limits are not a project-wide billing cap.

## Verification and privacy notes

- User text, model observations, and unknowns are kept separate in the processing schema.
- GPS and capture time are device-reported context, not proof that media is genuine or current.
- Report summaries, related-report hints, activity events, and review statuses currently live in browser memory; they do not sync across devices or survive a refresh. Submitted media is not stored on the server.
- The admin review view is a competition prototype without sign-in protection. Use fictional sample reports only.
- Before public use, add authenticated reviewer access, persistent storage with access controls, a retention/deletion policy, and appropriate organizational review. A public prototype cannot promise immunity from hacking.
- The interface uses illustrative sample reports and map markers; they are not live incidents or official alerts.
