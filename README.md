# Ledger and Draft
Two offline Windows apps: **Ledger** (spreadsheets) and **Draft** (documents).

## Install
See [install/INSTALL.md](install/INSTALL.md). Each app adds a desktop icon and an "Open with" entry. Excel and Word stay your default apps.

## Good to know
- Alt+Q searches every command. F1 lists the shortcuts. Tap Alt for Office key sequences such as Alt H O I.
- Ctrl+Shift+P saves a PDF in both apps.
- Once a file is saved as .xlsx or .docx, it autosaves. Unsaved work is offered back after a crash.
- Ledger: .xlsx, .csv, .tsv, PDF. Draft: .docx, .txt, PDF.
- Draft: dark mode darkens the page on screen only. View > White page in dark mode turns that off.

## Not supported
Macros, tracked changes and comments (text is kept, markup is not), text boxes and shapes, more than one section layout per document, password-protected files, and the old .xls and .doc formats.

## Changing the apps
- `src/sheet`, `src/doc`, `src/shared`: the apps. `electron/`: windows and files.
- First time: `npm install` (needs Node.js).
- Run: `npx vite build`, then `npx electron . --kind=sheet` (or `doc`).
- Tests: `bash test/run.sh sheet-a sheet-b doc-a doc-b doc-d life:sheet life:doc`
- Installers: `APP=sheet npx electron-builder --config build/builder.cjs --win` (or `APP=doc`). They land in `release/`, which isn't in the repo; upload them to a new release as `Ledger-Setup.exe` and `Draft-Setup.exe`.

## License
GPL v3, see [LICENSE](LICENSE). Ledger uses HyperFormula under the same license. Other open-source parts are listed in `build/LICENSES.txt`.
