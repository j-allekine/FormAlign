# FormAlign 0.8.5

## Included

- Certificate entry, review, PDF export, and print workflow.
- Local SQLite storage with upgrade migrations that preserve existing records and settings.
- Validation for calendar dates, time, age values, and birth/death ordering in both the app and database command.
- Ten-record table pagination and responsive layout.
- Bundled certificate scan for the print preview.

## Verification

- Frontend tests: 5 passed.
- SQLite and backend tests: 3 passed.
- Production Windows x64 NSIS installer built successfully.
- `npm audit`: no known vulnerabilities.

## Pilot limitations

- Records stay on one PC and are stored in a local SQLite database.
- There is no in-app backup/restore, account login, or role control. Keep using fictional records until the office approves a backup process and validates print alignment on its printer.
- The Windows installer is unsigned and may show an unknown publisher warning.
