# Systembolaget Calendar Sync

Automates keeping track of product releases from Systembolaget for configured entities by fetching product drops from Systembolaget's e-commerce API, synchronizing them to Google Calendar, uploading product images to Dropbox, and sending email notifications.

## Overview

This TypeScript project runs on Google Apps Script and synchronizes upcoming product releases from Systembolaget for one or multiple watched entities (`WATCHED_ENTITIES`) into a designated Google Calendar. It supports both daily incremental imports and full imports, dry-run test runs, product image uploads to Dropbox, and email notifications upon completion.

## Features

- **Multi-Entity Configuration**: Configure one or multiple watched producers/entities via `WATCHED_ENTITIES` (`id`, `searchQuery`, `folderName`, `enabled`, and optional `displayName` / `eventPrefix`), and set a standalone `TEST_SEARCH_QUERY` for single-query testing.
- **Dynamic Beverage Emojis & Titles**: Detects beverage types from product categories to assign dynamic emojis (`🍺`, `🥃`, `🍷`, `🍾`, `🍏`, `🥤`, with fallback `DEFAULT_RELEASE_EMOJI`) in event titles and email summaries, and builds fallback product URLs based on `categoryLevel1`.
- **Product Matching & Filtering**: Matches products against configured entities and filters releases by launch date for daily or full runs.
- **Dry-Run Testing**: Test daily or full runs against enabled watched entities or `TEST_SEARCH_QUERY` without writing to Google Calendar or Dropbox or sending emails.
- **Calendar Management**: Creates calendar events with detailed product descriptions, prices, alcohol percentages, standard glasses, and product links.
- **Duplicate Prevention**: Tracks existing events using markers (`[SB-CALENDAR:...]`) to avoid duplicate entries.
- **Dropbox Image Uploads**: Uploads product images to Dropbox beneath the base folder configured in `DROPBOX_FOLDER` (`<DROPBOX_FOLDER>/<folderName>/<YYYY>/`).
- **Email Notifications**: Sends a summary report of newly created events via email after live runs that create events.

## Configuration

The project uses configuration settings in `src/config.ts` and requires Google Apps Script properties (**Project Settings → Script Properties**) for authentication, storage paths, and notifications:

- `SYSTEMBOLAGET_API_KEY`: Subscription key for Systembolaget's external API.
- `NOTIFICATION_EMAIL`: Recipient address for import summary reports.
- `DROPBOX_ACCESS_TOKEN`: Scoped Dropbox access token with `files.content.write` permission (required when `ENABLE_DROPBOX_UPLOAD` is enabled).
- `DROPBOX_FOLDER`: Base folder path in Dropbox (for example `/Photos/`).

## Entrypoints

Global functions exposed on `globalThis` for Google Apps Script triggers and manual runs:

- `clearCalendar()`
- `importDaily()`
- `importFull()`
- `inspectApi()`
- `testEntityFilter()`
- `testImport()`
- `testImportDaily()`
- `testImportEntityDaily()`
- `testImportEntityFull()`
- `testImportFull()`

## Development & Build

This project uses Vite to bundle the TypeScript code for Google Apps Script (`dist/code.gs`). Install dependencies locally with `pnpm` while keeping `package-lock.json` updated for `npm` compatibility in the repository:

```cmd
:: Install dependencies
pnpm install

:: Build bundle for Google Apps Script
pnpm run build
```
