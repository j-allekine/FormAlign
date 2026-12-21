# FormAlign

Windows desktop app for saving local certificate records and printing mapped values onto pre-printed Philippine civil registry forms.

## Forms

- **Death Certificate** — Municipal Form No. 103. The front page is mapped; reverse-side items are not currently included in the app.
- **Certificate of Fetal Death** — Municipal Form No. 103A, mapped to the supplied one-page scan.

Each Windows PC keeps its own SQLite database. Records are not shared between computers.

## Install or update on Windows

Download the latest `FormAlign_*_x64-setup.exe` from [GitHub Releases](https://github.com/j-allekine/FormAlign/releases/latest) and run it.

To update an existing installation, close FormAlign and run the newer installer over the installed copy. **Do not uninstall the existing app first.** The installer updates the program; the records database is stored separately from the install folder at `%LOCALAPPDATA%\com.jallekine.formalign\records.sqlite3`.

On the first launch after an app version change, FormAlign creates a timestamped SQLite backup under `%LOCALAPPDATA%\com.jallekine.formalign\backups` and runs an integrity check before opening or migrating the database. If the backup fails, startup stops before the database is changed. The app identifier and data location remain stable between releases.

FormAlign does not currently download updates automatically. Install each update from GitHub Releases. The installers are unsigned, so Windows may show an unknown publisher warning; verify the download is from the official FormAlign release page.

## Backups and restore

The automatic per-version backup protects against a failed database migration. Keep an additional copy in an approved secure location to protect against computer or drive failure. Backup files contain certificate records and should be stored securely.

To restore an automatic backup, close FormAlign, open `%LOCALAPPDATA%\com.jallekine.formalign\backups`, and copy the desired backup over `%LOCALAPPDATA%\com.jallekine.formalign\records.sqlite3`.

## Printing

The death certificate layout is `src/assets/death-certificate.v1.json`; its approved coordinates and typography are retained. The fetal death layout is `src/assets/fetal-death.v1.json`. Both are mapped in PDF points and print at Actual Size (100%). Scanned templates are included in `public/death-certificate-scan.png` and `public/fetal-death-scan.png` for preview only; they are not embedded in generated PDFs. Windows Courier New Bold is loaded locally when generating PDFs.

## Development

Install Node.js, Rust, Visual Studio C++ Build Tools, and WebView2 as described in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Then run:

```powershell
npm ci
npm run tauri dev
```

Run frontend checks with `npm test` and Rust/database checks with `cargo test --manifest-path src-tauri/Cargo.toml`.
