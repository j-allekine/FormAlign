# FormAlign

Windows desktop app for saving completed death certificates and printing values onto pre-printed Municipal Form No. 103.

## Development

Install Node.js, Rust, Visual Studio C++ Build Tools and WebView2 as described in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Then run:

```powershell
npm ci
npm run tauri dev
```

The browser-only development preview is available with `npm run dev`. SQLite and PDF export require the Windows app. Copy the approved blank scan to `public/certificate-scan.png` to display it behind the preview. The scan is local and excluded from Git.

## Printing

The approved template is `src/assets/death-certificate.v1.json`. Its existing print anchors, baselines and typography are preserved. Section 28 is excluded; section 29 includes name in print, title or position, and date. Windows Courier New Bold is loaded from the workstation when generating the PDF. Print using Actual Size (100%).

## Install on Windows

Download the latest `FormAlign_*_x64-setup.exe` installer from the [GitHub Releases page](https://github.com/j-allekine/FormAlign/releases/latest) and run it on each Windows PC. To update, close FormAlign and run the newer installer over the installed copy. On the first launch of each new version, FormAlign backs up and verifies the existing database before opening or migrating it. The installer includes the blank certificate scan used in the preview. FormAlign does not currently download updates automatically; install each new release from GitHub.

Installers are currently unsigned, so Windows may show an unknown publisher warning. Verify that the installer came from the official FormAlign GitHub release before running it.

Each PC keeps its own records in `%LOCALAPPDATA%\com.jallekine.formalign\records.sqlite3`; records are not shared between computers. The database is outside the install folder, so reinstalling or upgrading should leave it in place. When a new app version first opens, FormAlign makes and verifies a timestamped SQLite backup in `%LOCALAPPDATA%\com.jallekine.formalign\backups` before initializing or migrating an existing database. If the backup fails, startup stops and shows an error before changing the database. Keep an additional copy in an approved secure location for protection against computer or drive failure.

To restore an automatic backup, close FormAlign, open `%LOCALAPPDATA%\com.jallekine.formalign\backups`, and copy the desired backup over `%LOCALAPPDATA%\com.jallekine.formalign\records.sqlite3`. Keep the backup files in a secure location because they contain certificate records.

This is a pilot build. It has no in-app backup/restore controls, user accounts, or role controls yet. Keep using fictional records until the office has approved a backup process and has validated printed alignment on its own printer. For development, run `npm ci` and `npm run tauri dev` on Windows.

