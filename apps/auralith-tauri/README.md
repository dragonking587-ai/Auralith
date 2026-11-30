# Auralith Reborn

The Tauri 2 / React Windows app on `tauri/auralith-reborn`. Its source lives here; the separate C# app in the repository root is not part of this build.

## Development

```sh
npm ci
npm run dev
```

For the desktop shell, install the Tauri Windows prerequisites and run `npm run tauri dev`. Native audio permissions, virtual camera, local server and updater behavior must be checked in the Windows app.

## Verification

```sh
npm run build
npx playwright install chromium
npm run test:ui
```

The build type-checks the app, verifies effect routing, quality tiers, overlays, polls, effect packs and version consistency, then bundles the checked-in source. It does not patch or rewrite source files. UI tests cover navigation, clean capture, compact layout, undo/redo and backdrop/project save/open. `PLAYWRIGHT_EXECUTABLE_PATH` can select an existing Chromium installation for these tests.

## Core workflows

- Import a backdrop, create a target, and stack audio-reactive effects in Editor.
- Choose Demo, Microphone or System / Shared Audio on Audio.
- Design frames, text and web/song cards on Overlay.
- Use Clean Capture (F11; Esc returns) or configure the Windows virtual camera on Output.
- Save/open portable `.auralith` projects and import/export `.aurapack` effect stacks.
- Manage audience polls and remote controls on Server and Devices.
- Check for signed updates on Home; configure help and feedback on Settings.

Effect Packs and OpenAI Vision remain available as expandable panels. The disabled local/neural AI experiment, unreachable duplicate reaction controls, old renderer pipeline and one-time source-patching scripts were removed. Existing effect IDs, scene format, application identity and update feed are unchanged.

## Release

The Windows release workflow builds the installer from `tauri/auralith-reborn`. Publishing is a separate action controlled by that workflow. A cleanup branch or pull request does not publish an installer or move the update feed. Keep `VERSION`, package metadata, Cargo metadata and Tauri metadata consistent using `scripts/sync-version.mjs` when preparing a release.
