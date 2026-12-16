# FormAlign

Windows desktop app for saving death certificate drafts and printing values onto pre-printed Municipal Form No. 103.

## Development

Install Node.js, Rust, Visual Studio C++ Build Tools and WebView2 as described in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Then run:

```powershell
npm ci
npm run tauri dev
```

The browser-only development preview is available with `npm run dev`. SQLite and PDF export require the Windows app. Copy the approved blank scan to `public/certificate-scan.png` to display it behind the preview. The scan is local and excluded from Git.

## Printing

The approved template is `src/assets/death-certificate.v1.json`. Its print anchors, baselines and typography are frozen. Sections 28 and 29 are excluded. Windows Courier New Bold is loaded from the workstation when generating the PDF. Print using Actual Size (100%).

## Installer

Run `npm run tauri build` on Windows. Find the setup executable under `src-tauri/target/release/bundle/nsis/`. Records are stored in the app's local data folder outside the install directory. This milestone uses fictional records while backup, restore, access controls and upgrade behavior are being prepared for deployment.
