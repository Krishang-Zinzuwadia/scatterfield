# Scatterfield

Scatterfield is a local-first spatial workspace for notes, links, images, and files. The primary web UI uses an Excalidraw-like infinite canvas; the repository also contains an Expo mobile client and a Tauri 2 desktop shell.

The product specification is in [`product.md`](product.md).

## Web app

Requires Node.js 22.13 or newer.

```powershell
npm install
npm run dev
```

The local app opens at `http://localhost:3000`. Browser data is stored in IndexedDB and remains usable offline. Cloud-backed file versions, cross-device availability, and account sync require the configured Cloudflare D1/R2 bindings.

Useful checks:

```powershell
npx tsc --noEmit
npm test
npm run build
npm run test:desktop
```

## Mobile app

The native Expo client lives in `mobile/` and focuses on capture, search, file access, transfers, and a compact canvas.

```powershell
cd mobile
Copy-Item .env.example .env.local
npm install
npm run typecheck
npm test
npx expo start
```

Set `EXPO_PUBLIC_CANVAS_API_URL` to an address reachable from the device. See [`mobile/README.md`](mobile/README.md) for supported flows and the current production-auth boundary.

## Desktop app

The Tauri shell reuses the web UI and adds native file dialogs, safe filesystem access, deep links, notifications, and release configuration.

```powershell
npm run desktop:dev
```

For a production build, set an exact HTTPS application origin first:

```powershell
$env:CANVAS_DESKTOP_URL = "https://canvas.example.com"
npm run desktop:build
```

See [`src-tauri/README.md`](src-tauri/README.md) for updater signing and security details.

## Cloud data

The backend targets Cloudflare Workers with D1 for metadata and R2 for file bodies. Drizzle migrations are under `drizzle/`. Uploads use resumable 8 MiB multipart chunks, SHA-256 verification, quota reservations, and stale-session cleanup. Hosting configuration and binding declarations live in `.openai/` and `vite.config.ts`.

Never commit production credentials, updater signing keys, or local environment files.
