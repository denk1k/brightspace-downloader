# Brightspace Course Exporter (Chrome Extension)

A Manifest V3 Chrome extension styled with the **Detent UI** design system (`ui-test-2`, audio-free) that exports Brightspace courses—numbered module folders, formal topics, embedded description links (`quickLink.d2l` & `/content/enforced/`), per-module `README.md` summaries, and a root `course_export.json` manifest—directly to any local folder on disk via the File System Access API.

## Architecture

- **Toolbar Popup (`popup.html`)**: Inspects the active Brightspace tab (in `MAIN` world) to read `orgUnitId`, course title, auth token (`D2L.Fetch.Tokens` / `XSRF.Token`), and the course Table of Contents. Lets you toggle modules, set the max file size cap, toggle **Single folder (no subfolders)** flat export mode, switch between **Pad** (light) and **Studio** (dark) modes, and pick any of the 6 Detent chromatic spine voices.
- **Export Bench (`workbench.html`)**: Opens in a dedicated extension tab so Chrome's native `showDirectoryPicker()` folder dialog and long-running file streams remain active without the popup auto-closing. Features live 16-LED segmented progress, an analog sync dial, download/skip/failure telemetry, a timestamped activity tape, and clean cancel support.

## Install in Chrome (Unpacked)

1. Install dependencies and build the extension:
   ```bash
   npm install
   npm run build
   ```
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `dist/` folder inside this project.
5. Navigate to any Brightspace course page (e.g., `/d2l/home/<orgUnitId>` or `/d2l/le/lessons/<orgUnitId>`) and click the **Brightspace Course Exporter** toolbar icon.

## Development

```bash
npm run typecheck
npm run build
```
