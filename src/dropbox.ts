import { CONFIG, getDropboxAccessToken_, getDropboxFolder_ } from './config';
import { isHttpSuccess_ } from './api';

const DROPBOX_UPLOAD_URL = 'https://content.dropboxapi.com/2/files/upload';
const DEFAULT_IMAGE_BASENAME = 'product-image';
const DEFAULT_IMAGE_EXTENSION = 'png';
const DEFAULT_DROPBOX_FOLDER = '/Photos';
const FALLBACK_CATEGORY = 'Releases';
const FALLBACK_DATE_LABEL = '0000-00-00';
const YEAR_DATE_FORMAT = 'yyyy';
const FULL_DATE_FORMAT = 'yyyy-MM-dd';
const USER_AGENT = 'Mozilla/5.0';

function cleanDisplaySegment_(value: string | null | undefined): string {
  return String(value || '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeRootFolder_(folderPath: string | null | undefined): string {
  const cleaned = String(folderPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+$/g, '');

  if (!cleaned) return DEFAULT_DROPBOX_FOLDER;
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

function formatFolderSegment_(value: string): string {
  const cleaned = String(value || '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return FALLBACK_CATEGORY;
  return cleaned;
}

function resolveCategoryFolderName_(categoryOrQuery: string): string {
  const normalizedInput = String(categoryOrQuery || '').trim().toLowerCase();
  const entities: Array<{ searchQuery?: string; folderName?: string; displayName?: string }> =
    CONFIG.WATCHED_ENTITIES || [];

  const matchedEntity = entities.find(
    (entity) =>
      String(entity.searchQuery || '').trim().toLowerCase() === normalizedInput ||
      String(entity.folderName || '').trim().toLowerCase() === normalizedInput ||
      String(entity.displayName || '').trim().toLowerCase() === normalizedInput
  );

  if (matchedEntity?.folderName) {
    return formatFolderSegment_(matchedEntity.folderName);
  }

  return formatFolderSegment_(categoryOrQuery);
}

function resolveReleaseYear_(launchDate: Date | null): string {
  if (launchDate && !isNaN(launchDate.getTime())) {
    return Utilities.formatDate(launchDate, Session.getScriptTimeZone(), YEAR_DATE_FORMAT);
  }
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), YEAR_DATE_FORMAT);
}

function formatLaunchDateLabel_(launchDate: Date | null): string {
  if (!launchDate || isNaN(launchDate.getTime())) return FALLBACK_DATE_LABEL;
  return Utilities.formatDate(launchDate, Session.getScriptTimeZone(), FULL_DATE_FORMAT);
}

function extractImageVariantName_(imageUrl: string, fallbackExtension: string): string {
  const cleanExtension =
    String(fallbackExtension || DEFAULT_IMAGE_EXTENSION)
      .trim()
      .toLowerCase()
      .replace(/^\.+/, '') || DEFAULT_IMAGE_EXTENSION;

  const withoutQuery = String(imageUrl || '').split('?')[0];
  const rawFileName = withoutQuery.split('/').pop() || '';
  const cleanedFileName = cleanDisplaySegment_(rawFileName);

  if (!cleanedFileName) return `${DEFAULT_IMAGE_BASENAME}.${cleanExtension}`;
  if (/\.[a-z0-9]+$/i.test(cleanedFileName)) return cleanedFileName;
  return `${cleanedFileName}.${cleanExtension}`;
}

export function buildProductImageFileName_(
  launchDate: Date | null,
  producerName: string,
  productNameThin: string,
  imageUrl: string,
  extension: string
): string {
  const datePart = formatLaunchDateLabel_(launchDate);
  const producerPart = cleanDisplaySegment_(producerName);
  const titlePart = cleanDisplaySegment_(productNameThin);
  const variantPart = extractImageVariantName_(imageUrl, extension);

  const segments = [datePart, producerPart, titlePart, variantPart].filter(Boolean);
  return segments.join(' - ');
}

function buildDropboxPath_(fileName: string, category: string, launchDate: Date | null): string {
  const rootFolder = normalizeRootFolder_(getDropboxFolder_());
  const categoryFolder = resolveCategoryFolderName_(category || CONFIG.SEARCH_QUERY);
  const yearFolder = resolveReleaseYear_(launchDate);
  const safeFileName = cleanDisplaySegment_(fileName) || `${DEFAULT_IMAGE_BASENAME}.${DEFAULT_IMAGE_EXTENSION}`;
  return `${rootFolder}/${categoryFolder}/${yearFolder}/${safeFileName}`;
}

function fetchImageBlob_(imageUrl: string): GoogleAppsScript.Base.Blob {
  const response = UrlFetchApp.fetch(imageUrl, {
    method: 'get',
    muteHttpExceptions: true,
    headers: {
      'User-Agent': USER_AGENT,
    },
  });

  const statusCode = response.getResponseCode();
  if (!isHttpSuccess_(statusCode)) {
    throw new Error(`Failed to download image from ${imageUrl}: HTTP ${statusCode}`);
  }

  return response.getBlob();
}

export function uploadImageToDropbox_(
  imageUrl: string,
  fileName: string,
  category: string = CONFIG.SEARCH_QUERY,
  launchDate: Date | null = null
): void {
  if (!imageUrl) return;

  const imageBlob = fetchImageBlob_(imageUrl);
  const dropboxPath = buildDropboxPath_(fileName, category, launchDate);

  const response = UrlFetchApp.fetch(DROPBOX_UPLOAD_URL, {
    method: 'post',
    muteHttpExceptions: true,
    headers: {
      Authorization: `Bearer ${getDropboxAccessToken_()}`,
      'Dropbox-API-Arg': JSON.stringify({
        path: dropboxPath,
        mode: 'add',
        autorename: false,
        mute: false,
      }),
      'Content-Type': 'application/octet-stream',
    },
    payload: imageBlob.getBytes(),
  });

  const statusCode = response.getResponseCode();
  if (!isHttpSuccess_(statusCode)) {
    throw new Error(`Dropbox upload failed for ${dropboxPath}: HTTP ${statusCode} - ${response.getContentText()}`);
  }

  Logger.log(`UPLOADED TO DROPBOX: ${dropboxPath}`);
}