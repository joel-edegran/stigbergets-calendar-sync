import { ImageImportEntityConfig, WatchedEntityConfig } from './types';

const SECONDS_PER_HOUR = 3600;
const HOURS_PER_TOKEN_CACHE = 3;
const TOKEN_REFRESH_BUFFER_SECONDS = 300;
const MAXIMUM_CACHE_TTL_SECONDS = 21600;
const MINIMUM_CACHE_TTL_SECONDS = 60;
const DEFAULT_PAGE_SIZE = 30;
const MAXIMUM_PAGES = 100;
const DEFAULT_RELEASE_START_HOUR = 10;
const DEFAULT_RELEASE_START_MINUTE = 0;
const DEFAULT_RELEASE_END_HOUR = 19;
const DEFAULT_RELEASE_END_MINUTE = 0;
const DEFAULT_DAILY_LOOKBACK_DAYS = 7;
const GRAMS_PER_ALCOHOL_PERCENT_AND_ML = 0.789;
const GRAMS_PER_STANDARD_GLASS = 12;

export const WATCHED_ENTITIES: WatchedEntityConfig[] = [
  {
    identifier: 'stigbergets',
    searchQuery: 'stigberget',
    folderName: 'Stigbergets',
    isEnabled: true,
    hasCalendarSync: true,
    hasImageSave: true,
  },
  {
    identifier: 'ardbeg',
    searchQuery: 'ardbeg',
    folderName: 'Ardbeg',
    displayName: 'Ardbeg',
    isEnabled: true,
    hasCalendarSync: true,
    hasImageSave: true,
  },
  {
    identifier: 'big-peat',
    searchQuery: 'big peat',
    folderName: 'Big Peat',
    displayName: 'Big Peat',
    isEnabled: true,
    hasCalendarSync: true,
    hasImageSave: true,
  },
];

export const IMAGE_IMPORT_ENTITIES: ImageImportEntityConfig[] = [
  {
    identifier: 'stigbergets',
    searchQuery: 'stigberget',
    folderName: 'Stigbergets',
    isEnabled: true,
  },
];

export const TEST_SEARCH_QUERY = 'ardbeg';

export const CONFIG = {
  apiUrl: 'https://api-extern.systembolaget.se/sb-api-ecommerce/v1/productsearch/search',
  dropboxTokenUrl: 'https://api.dropboxapi.com/oauth2/token',
  dropboxTokenCacheKey: 'DROPBOX_CACHED_ACCESS_TOKEN',
  dropboxTokenCacheSeconds: HOURS_PER_TOKEN_CACHE * SECONDS_PER_HOUR,
  dropboxTokenRefreshBufferSeconds: TOKEN_REFRESH_BUFFER_SECONDS,
  minimumCacheTtlSeconds: MINIMUM_CACHE_TTL_SECONDS,
  maximumCacheTtlSeconds: MAXIMUM_CACHE_TTL_SECONDS,
  watchedEntities: WATCHED_ENTITIES,
  imageImportEntities: IMAGE_IMPORT_ENTITIES,
  testSearchQuery: TEST_SEARCH_QUERY,
  dropboxFolder: '/Photos',
  pageSize: DEFAULT_PAGE_SIZE,
  maxPages: MAXIMUM_PAGES,
  calendarName: 'Systembolaget',
  releaseStartHour: DEFAULT_RELEASE_START_HOUR,
  releaseStartMinute: DEFAULT_RELEASE_START_MINUTE,
  releaseEndHour: DEFAULT_RELEASE_END_HOUR,
  releaseEndMinute: DEFAULT_RELEASE_END_MINUTE,
  location: 'Systembolaget',
  releasePrefix: 'Release: ',
  defaultReleaseEmoji: '🛒',
  shouldSkipExistingEvents: true,
  isDropboxUploadEnabled: true,
  dailyLookbackDays: DEFAULT_DAILY_LOOKBACK_DAYS,
  logSeparator: '========================================',
  logSubSeparator: '----------------------------------------',
  areEmailNotificationsEnabled: true,
  gramsPerAlcoholPercentAndMl: GRAMS_PER_ALCOHOL_PERCENT_AND_ML,
  gramsPerStandardGlass: GRAMS_PER_STANDARD_GLASS,
};

export interface DropboxCredentials {
  refreshToken: string;
  appKey: string;
  appSecret: string;
}

export interface ConfigValidationOptions {
  requiresDropbox?: boolean;
  requiresEmail?: boolean;
}

function getScriptProperties(): GoogleAppsScript.Properties.Properties {
  return PropertiesService.getScriptProperties();
}

export function getApiKey(): string {
  const apiKey = getScriptProperties().getProperty('SYSTEMBOLAGET_API_KEY');
  if (!apiKey) {
    throw new Error(
      'Script Property "SYSTEMBOLAGET_API_KEY" is missing.\n\nGo to Project Settings -> Script Properties and add the API key there.'
    );
  }
  return apiKey.trim();
}

export function getDropboxCredentials(): DropboxCredentials {
  const properties = getScriptProperties();
  const refreshToken = (properties.getProperty('DROPBOX_REFRESH_TOKEN') || '').trim();
  const appKey = (properties.getProperty('DROPBOX_APP_KEY') || '').trim();
  const appSecret = (properties.getProperty('DROPBOX_APP_SECRET') || '').trim();

  if (!refreshToken || !appKey || !appSecret) {
    throw new Error(
      'Missing Dropbox OAuth Script Properties. Set DROPBOX_REFRESH_TOKEN, DROPBOX_APP_KEY, and DROPBOX_APP_SECRET.'
    );
  }

  return { refreshToken, appKey, appSecret };
}

export function getDropboxFolderPath(): string {
  const configuredFolder = getScriptProperties().getProperty('DROPBOX_FOLDER');
  return configuredFolder ? configuredFolder.trim() : CONFIG.dropboxFolder;
}

export function getNotificationEmail(): string {
  const email = getScriptProperties().getProperty('NOTIFICATION_EMAIL');
  if (!email) {
    throw new Error(
      'Script Property "NOTIFICATION_EMAIL" is missing.\n\nGo to Project Settings -> Script Properties and add the notification email there.'
    );
  }
  return email.trim();
}

export function isEntityEnabled(entity: ImageImportEntityConfig): boolean {
  return entity.isEnabled === true;
}

export function canSyncCalendar(entity: WatchedEntityConfig): boolean {
  return isEntityEnabled(entity) && entity.hasCalendarSync === true;
}

export function canSaveImage(entity: WatchedEntityConfig): boolean {
  return isEntityEnabled(entity) && entity.hasImageSave === true;
}

export function getEnabledWatchedEntities(): WatchedEntityConfig[] {
  return CONFIG.watchedEntities.filter(isEntityEnabled);
}

export function getEnabledImageImportEntities(): ImageImportEntityConfig[] {
  return CONFIG.imageImportEntities.filter(isEntityEnabled);
}

export function getEntityDisplayName(entity: ImageImportEntityConfig): string {
  return entity.displayName?.trim() || entity.folderName;
}

export function buildTestEntity(searchQuery: string): WatchedEntityConfig {
  const trimmedQuery = String(searchQuery || '').trim();
  if (!trimmedQuery) {
    throw new Error('CONFIG.testSearchQuery is empty.');
  }

  const matchedEntity = CONFIG.watchedEntities.find(
    (entity) =>
      entity.searchQuery.toLowerCase() === trimmedQuery.toLowerCase() ||
      entity.identifier.toLowerCase() === trimmedQuery.toLowerCase()
  );

  if (matchedEntity) {
    return {
      ...matchedEntity,
      searchQuery: trimmedQuery,
      isEnabled: true,
      hasCalendarSync: matchedEntity.hasCalendarSync ?? true,
      hasImageSave: matchedEntity.hasImageSave ?? true,
    };
  }

  const normalizedLabel = trimmedQuery
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  return {
    identifier: trimmedQuery.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'test-entity',
    searchQuery: trimmedQuery,
    folderName: normalizedLabel,
    displayName: normalizedLabel,
    isEnabled: true,
    hasCalendarSync: true,
    hasImageSave: true,
  };
}

export function validateConfig(options?: ConfigValidationOptions): void {
  getApiKey();
  if (!CONFIG.apiUrl) {
    throw new Error('CONFIG.apiUrl is missing.');
  }

  const shouldCheckDropbox = options?.requiresDropbox ?? CONFIG.isDropboxUploadEnabled;
  if (shouldCheckDropbox) {
    getDropboxCredentials();
  }

  const shouldCheckEmail = options?.requiresEmail ?? CONFIG.areEmailNotificationsEnabled;
  if (shouldCheckEmail) {
    getNotificationEmail();
  }
}