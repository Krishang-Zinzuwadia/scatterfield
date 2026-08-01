# Scatterfield Mobile

An isolated Expo client for the mobile capture and access slice of the Scatterfield PRD. It intentionally does not reproduce the desktop dashboard. The five native destinations are Home, Scatterfield, Add, Transfers, and Me.

## Run it

```powershell
cd mobile
Copy-Item .env.example .env.local
npm install
npm run typecheck
npm test
npx expo start
```

Try Expo Go first. Every runtime package in this app is Expo Go-compatible; no custom native build is required for the implemented screens.

Set `EXPO_PUBLIC_CANVAS_API_URL` to the reachable web/backend origin. A physical phone cannot reach the development machine through `localhost`; use the machine's private-network address, for example `http://192.168.1.20:3000`.

## Implemented mobile flows

- Secure token/server setup with credentials stored in SecureStore on iOS and Android.
- Native tab and stack navigation with focused search, workspace, capture, and file-detail routes.
- Recent workspace access and a compact canvas with two-finger pan, pinch zoom, selection, long-press open, plus an accessible list view.
- Global cached search across object names, note text, links, file names, and tags.
- One-screen note, link, and document-picker capture. `canvas://capture?url=...` and `canvas://capture?text=...` are share-friendly deep links.
- Offline note/link queue with optimistic cached placement and idempotent replay against the latest account-state version.
- Multipart uploads with SHA-256 hashing, confirmed-part resume, deduplication handling, and persistent status.
- Range-resumable downloads written in chunks, SHA-256 verification, local availability reporting, and native sharing.
- Device list, cross-device file requests, transfer controls, and local sync/storage preferences.

## Backend contract and authentication limitation

The client calls only routes that exist in the repository: `/api/session`, `/api/state`, `/api/files`, `/api/devices`, their existing detail/policy routes, and the existing multipart `/api/uploads` routes.

The current backend identifies users from hosting-provided `oai-authenticated-user-*` headers and does not validate bearer tokens itself. The mobile client sends the SecureStore token as `Authorization: Bearer …`, but production account sign-in cannot succeed until the server or hosting gateway exchanges/validates that token. Local preview works against a localhost/private-network development server because the current identity helper intentionally provisions a local preview user. The UI surfaces this boundary instead of reporting a false successful sign-in.

Expo Go cannot install an iOS Share Extension or Android share-target manifest entry. The `/capture` deep-link route accepts shared text/URLs today; a store build can add true OS share-sheet targets later without changing the capture screen or data flow.

## Structure

`src/app` contains route files only. Screen bodies live in `src/screens`, shared UI in `src/components`, API contracts in `src/api`, and local-first queues/providers in `src/state`.

