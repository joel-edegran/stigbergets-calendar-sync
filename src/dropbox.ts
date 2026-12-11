import { isHttpSuccess } from './api';
import { CONFIG, getDropboxFolderPath } from './config';
import { getDropboxAccessToken } from './dropboxAuthentication';
import { buildProductImageFileName, sanitizeDisplaySegment } from './productImage';
import { ImageUploadOptions } from './types';

const DROPBOX_UPLOAD_URL = 'https://content.dropboxapi.com/2/files/upload';
const DROPBOX_GET_METADATA_URL = 'https://api.dropboxapi.com/2/files/get_metadata';
const HTTP_STATUS_UNAUTHORIZED = 401;
const HTTP_STATUS_NOT_FOUND = 409;
const MAXIMUM_AUTH_ATTEMPTS = 2;
const FIRST_ATTEMPT_INDEX = 0;
const FALLBACK_CATEGORY = 'Releases';
const YEAR_DATE_FORMAT = 'yyyy';
const DEFAULT_USER_AGENT = 'Mozilla/5.0';

function normalizeRootFolderPath(folderPath: string | null | undefined): string {
  const cleanedPath = String(folderPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+$/g, '');

  if (!cleanedPath) {
    return CONFIG.dropboxFolder;
  }

  return cleanedPath.startsWith('/') ? cleanedPath : `/${cleanedPath}`;
}

function formatFolderSegment(value: string): string {
  const cleanedSegment = sanitizeDisplaySegment(value);
  return cleanedSegment || FALLBACK_CATEGORY;
}

function resolveCategoryFolderName(categoryOrQuery: string): string {
  const normalizedInput = String(categoryOrQuery || '').trim().toLowerCase();
  const knownEntities = [
    ...(CONFIG.watchedEntities || []),
    ...(CONFIG.imageImportEntities || []),
  ];

  const matchedEntity = knownEntities.find(
    (entity) =>
      String(entity.searchQuery || '').trim().toLowerCase() === normalizedInput ||
      String(entity.folderName || '').trim().toLowerCase() === normalizedInput ||
      String(entity.displayName || '').trim().toLowerCase() === normalizedInput
  );

  if (matchedEntity?.folderName) {
    return formatFolderSegment(matchedEntity.folderName);
  }

  return formatFolderSegment(categoryOrQuery);
}

function resolveReleaseYear(launchDate: Date | null): string {
  const targetDate =
    launchDate && !Number.isNaN(launchDate.getTime()) ? launchDate : new Date();
  return Utilities.formatDate(targetDate, Session.getScriptTimeZone(), YEAR_DATE_FORMAT);
}

function buildDropboxPath(fileName: string, category: string, launchDate: Date | null): string {
  const rootFolder = normalizeRootFolderPath(getDropboxFolderPath());
  const categoryFolder = resolveCategoryFolderName(category || FALLBACK_CATEGORY);
  const yearFolder = resolveReleaseYear(launchDate);
  const safeFileName = sanitizeDisplaySegment(fileName) || 'product-image.png';
  return `${rootFolder}/${categoryFolder}/${yearFolder}/${safeFileName}`;
}

function doesDropboxFileExist(dropboxPath: string): boolean {
  for (let attemptIndex = FIRST_ATTEMPT_INDEX; attemptIndex < MAXIMUM_AUTH_ATTEMPTS; attemptIndex++) {
    const isRetry = attemptIndex > FIRST_ATTEMPT_INDEX;
    const accessToken = getDropboxAccessToken({ isForceRefresh: isRetry });
    const response = UrlFetchApp.fetch(DROPBOX_GET_METADATA_URL, {
      method: 'post',
      muteHttpExceptions: true,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      payload: JSON.stringify({
        path: dropboxPath,
      }),
    });

    const statusCode = response.getResponseCode();
    if (isHttpSuccess(statusCode)) {
      return true;
    }

    if (statusCode === HTTP_STATUS_NOT_FOUND) {
      return false;
    }

    if (statusCode === HTTP_STATUS_UNAUTHORIZED && !isRetry) {
      continue;
    }

    throw new Error(
      `Dropbox metadata check failed for ${dropboxPath}: HTTP ${statusCode} - ${response.getContentText()}`
    );
  }

  return false;
}

function downloadImageBlob(imageUrl: string): GoogleAppsScript.Base.Blob {
  const response = UrlFetchApp.fetch(imageUrl, {
    method: 'get',
    muteHttpExceptions: true,
    headers: {
      'User-Agent': DEFAULT_USER_AGENT,
    },
  });

  const statusCode = response.getResponseCode();
  if (!isHttpSuccess(statusCode)) {
    throw new Error(`Failed to download image from ${imageUrl}: HTTP ${statusCode}`);
  }

  return response.getBlob();
}

export interface UploadImageRequest {
  imageUrl: string;
  fileName: string;
  category?: string;
  launchDate?: Date | null;
  options?: ImageUploadOptions;
}

export function uploadImageToDropbox(request: UploadImageRequest): void {
  if (!request.imageUrl) {
    return;
  }

  const dropboxPath = buildDropboxPath(
    request.fileName,
    request.category || FALLBACK_CATEGORY,
    request.launchDate ?? null
  );
  const shouldOverwrite = request.options?.shouldOverwrite === true;
  const shouldSkipExisting = request.options?.shouldSkipExisting === true && !shouldOverwrite;

  if (shouldSkipExisting && doesDropboxFileExist(dropboxPath)) {
    Logger.log(`ALREADY EXISTS IN DROPBOX (SKIPPED): ${dropboxPath}`);
    return;
  }

  const imageBlob = downloadImageBlob(request.imageUrl);
  const uploadMode = shouldOverwrite ? 'overwrite' : 'add';

  for (let attemptIndex = FIRST_ATTEMPT_INDEX; attemptIndex < MAXIMUM_AUTH_ATTEMPTS; attemptIndex++) {
    const isRetry = attemptIndex > FIRST_ATTEMPT_INDEX;
    const accessToken = getDropboxAccessToken({ isForceRefresh: isRetry });
    const response = UrlFetchApp.fetch(DROPBOX_UPLOAD_URL, {
      method: 'post',
      muteHttpExceptions: true,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Dropbox-API-Arg': JSON.stringify({
          path: dropboxPath,
          mode: uploadMode,
          autorename: false,
          mute: false,
        }),
        'Content-Type': 'application/octet-stream',
      },
      payload: imageBlob.getBytes(),
    });

    const statusCode = response.getResponseCode();
    if (isHttpSuccess(statusCode)) {
      const actionLabel = shouldOverwrite ? 'OVERWROTE IN DROPBOX' : 'UPLOADED TO DROPBOX';
      Logger.log(`${actionLabel}: ${dropboxPath}`);
      return;
    }

    if (statusCode === HTTP_STATUS_UNAUTHORIZED && !isRetry) {
      continue;
    }

    throw new Error(
      `Dropbox upload failed for ${dropboxPath}: HTTP ${statusCode} - ${response.getContentText()}`
    );
  }
}

export { buildProductImageFileName };