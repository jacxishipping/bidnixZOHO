# JXBidding Desktop

This is the first Windows desktop shell for JXBidding. It uses Electron to open the deployed web app in a desktop window while keeping the existing Next.js frontend and NestJS backend unchanged.

## Requirements

- Node.js 20 or newer
- npm
- Windows for installer builds

## Install

```powershell
cd desktop
npm install
```

## Run

```powershell
npm run start
```

By default the app opens:

```text
https://j-xbidding.vercel.app
```

To point the shell at a local or staging frontend, create `desktop/.env`:

```dotenv
JXBIDDING_DESKTOP_URL=http://localhost:3000
```

Then run:

```powershell
npm run start
```

You can also use a one-off environment override from PowerShell:

```powershell
$env:JXBIDDING_DESKTOP_URL="http://localhost:3000"
npm run start
```

## Build A Windows Installer

```powershell
npm run dist:win
```

The installer output is written to `desktop/release/`.

## Download From GitHub

Desktop installers are published in this repository's GitHub Releases:

https://github.com/jacxi-shipping/JXbidding/releases

Download the latest `JXBidding Setup *.exe` from the release assets.

## Publish A Desktop Release

This repo includes a GitHub Actions workflow at `.github/workflows/desktop-release.yml`.

You can publish in two ways:

1. Push a desktop tag (recommended):

```powershell
git tag desktop-v0.1.0
git push origin desktop-v0.1.0
```

2. Run the `Desktop Release` workflow manually from the Actions tab.

The workflow builds the Windows installer from `desktop/`, then creates or updates a GitHub Release and uploads `.exe`, `.yml`, and `.blockmap` assets.

## Shape

- `src/main.js` creates the Electron `BrowserWindow`, controls navigation, and loads the JXBidding URL.
- `src/preload.js` exposes a small, safe desktop bridge to the web content.
- `src/offline.html` is shown when the web app cannot be loaded.

Next steps can add auto-update, native notifications, deep links, and a tray menu.
