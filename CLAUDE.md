# CLAUDE.md

This file provides guidance for working with the **ModelLens** repository.

## Project Overview

ModelLens is a Tauri 2 desktop application for browsing and managing generative AI image models (Stable Diffusion, Flux, LoRA, etc.) across Local filesystem and WebDAV data sources.

## Tech Stack

- **Backend**: Rust + Tauri 2 (`src-tauri/`)
  - `src-tauri/src/models.rs`: Shared serializable structs
  - `src-tauri/src/config.rs`: Persistent `config.json` in `app_data_dir`
  - `src-tauri/src/cache.rs`: SQLite (`rusqlite` bundled) metadata cache + disk image cache
  - `src-tauri/src/local_source.rs`: Local directory scanning, preview image discovery, `.json` metadata read/write
  - `src-tauri/src/webdav_source.rs`: WebDAV `PROPFIND`/`GET`/`PUT` via `reqwest` + `quick-xml`
  - `src-tauri/src/civitai.rs`: Streaming SHA-256 hashing, Civitai API lookup, preview download, and background batch crawler with `crawl-progress` events
  - `src-tauri/src/lib.rs`: Tauri commands & `AppState`
- **Frontend**: React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + `lucide-react` (`src/`)
  - `src/api.ts`: Typed Tauri `invoke` / `listen` bridge + in-memory preview cache
  - `src/i18n.ts`: `zh-CN` & `en-US` translations
  - `src/components/`: `Sidebar`, `Toolbar`, `ModelCard`, `ModelListRow`, `DetailDrawer`, `SettingsModal`, `CrawlModal`

## Development Commands

```bash
pnpm install        # Install frontend dependencies
pnpm dev            # Run Vite dev server only
pnpm build          # Type-check (tsc) and build frontend
pnpm tauri:dev      # Start Tauri 2 desktop app in dev mode
pnpm tauri:build    # Build production desktop bundle
```
