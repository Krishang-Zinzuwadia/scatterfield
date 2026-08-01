# Scatterfield desktop shell

This directory wraps the existing Scatterfield web application with Tauri 2. It does
not fork or duplicate the React UI.

## Development

From the repository root:

```powershell
npm run desktop:dev
```

Tauri starts `npm run dev` and loads `http://localhost:3000`. The webview keeps
native drag-and-drop enabled and restores its size, position, and maximized
state between launches.

## Production builds

Release builds deliberately have no default remote origin. Set the deployed,
HTTPS Scatterfield URL before building:

```powershell
$env:CANVAS_DESKTOP_URL = "https://canvas.example.com"
npm run desktop:build
```

The build script validates the URL and generates a temporary Tauri override.
Only that exact origin receives the desktop capability. The generated file is
removed after the build and is ignored by Git.

Updater artifacts remain disabled until a real release service and signing
keys exist. To enable them, set all of the following in the build environment:

```powershell
$env:CANVAS_UPDATER_ENDPOINT = "https://releases.example.com/latest.json"
$env:CANVAS_UPDATER_PUBKEY = "<Tauri updater public key contents>"
$env:TAURI_SIGNING_PRIVATE_KEY = "<private key path or contents>"
npm run desktop:build
```

The private key is never copied into configuration or the repository.
Platform code signing and notarization still need their platform-specific CI
credentials before public distribution.

## Browser bridge

The shell exposes `window.canvasDesktop` only inside Tauri. It provides native
open/save dialogs, reads and writes only app-owned or user-selected paths,
opens/reveals user-selected files, sends configurable OS notifications, and
checks for updates only when updater permissions were included at build time.

Native events are queued until the React application subscribes:

```ts
const stopDrop = window.canvasDesktop?.events.on("file-drop", ({ paths, position }) => {
  // Stage the paths in the existing upload flow at the canvas coordinates.
});

const stopLink = window.canvasDesktop?.events.on("deep-link", ({ url }) => {
  // Handle canvas://workspace/<id>, canvas://open, or canvas://add.
});
```

The bridge contract is declared in `bridge.d.ts`. Native paths are not read
automatically on drop; the application must explicitly call `readFile`, which
keeps large-file transfer and quota decisions in the existing Scatterfield flow.

## Security boundary

- Production builds accept HTTPS only and pin IPC capabilities to one origin.
- Top-level navigation is limited to the configured app origin (or localhost in
  development). External links should use `openExternal`.
- There is no command-spawning shell permission. “Open” uses Tauri's scoped
  opener plugin instead.
- File-system writes are limited to app-owned directories and paths granted by
  a native open/save dialog or native file drop. Persisted scope restores those
  explicit grants after restart.
- Only `canvas://workspace`, `canvas://open`, and `canvas://add` links are passed
  to the application. Other custom-link hosts are ignored.
- Update install APIs are not granted unless the build has an HTTPS endpoint,
  public key, and signing private key.

