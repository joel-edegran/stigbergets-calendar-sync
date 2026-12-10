# Systembolaget Calendar Sync

Automates keeping track of product releases from Systembolaget for configured entities by fetching product drops from Systembolaget's e-commerce API, synchronizing them to Google Calendar, uploading product images to Dropbox, and sending email notifications.

## Overview

This TypeScript project runs on Google Apps Script and synchronizes upcoming product releases from Systembolaget for one or multiple watched entities (`WATCHED_ENTITIES`) into a designated Google Calendar. It supports both daily incremental imports and full imports, uploads product images to Dropbox, and sends a summary email upon completion.

## Features

- **Multi-Entity Configuration**: Configure one or multiple watched producers/entities via `WATCHED_ENTITIES` (`id`, `searchQuery`, `folderName`, and optional `displayName` / `eventPrefix`), with `DEFAULT_ENTITY_ID` (`""` by default, falling back to the first configured entity) and `DEFAULT_CALENDAR_NAME` (`"Systembolaget"`).
- **Product Matching & Filtering**: Matches products against configured entities and filters releases by launch date for daily or full runs.
- **Calendar Management**: Creates calendar events with detailed product descriptions, prices, alcohol percentages, standard glasses, and product links.
- **Duplicate Prevention**: Tracks existing events using markers (`[SB-CALENDAR:...]`) to avoid duplicate entries.
- **Dropbox Image Uploads**: Uploads product images to Dropbox beneath the base folder configured in `DROPBOX_FOLDER` (`<DROPBOX_FOLDER>/<folderName>/<YYYY>/`).
- **Email Notifications**: Sends a summary report of newly created events via email after runs that create events.

## Configuration

The project uses configuration settings in `src/config.ts` and requires Google Apps Script properties (**Project Settings → Script Properties**) for authentication, storage paths, and notifications:

- `SYSTEMBOLAGET_API_KEY`: Subscription key for Systembolaget's external API.
- `NOTIFICATION_EMAIL`: Recipient address for import summary reports.
- `DROPBOX_ACCESS_TOKEN`: Scoped Dropbox access token with `files.content.write` permission (required when `ENABLE_DROPBOX_UPLOAD` is enabled).
- `DROPBOX_FOLDER`: Base folder path in Dropbox (for example `/Photos/`).

## Entrypoints

Global functions exposed on `globalThis` for Google Apps Script triggers and manual runs:

- `importReleasesDaily()`
- `importReleasesAll()`
- `importAllWatchedEntitiesDaily()`
- `importAllWatchedEntitiesFull()`
- `testEntityFilter()`
- `testImport()`
- `inspectApi()`
- `clearCalendar()`

## Development & Build

This project uses Vite to bundle the TypeScript code for Google Apps Script (`dist/code.gs`). Install dependencies locally with `pnpm` while keeping `package-lock.json` updated for `npm` compatibility in the repository:

```cmd
:: Install dependencies
pnpm install

:: Build bundle for Google Apps Script
pnpm run build
```
