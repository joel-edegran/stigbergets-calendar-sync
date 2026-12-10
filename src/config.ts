export interface WatchedEntityConfig {
  id: string;
  searchQuery: string;
  folderName: string;
  eventPrefix?: string;
}

export interface Config {
  API_URL: string;
  DEFAULT_ENTITY_ID: string;
  WATCHED_ENTITIES: WatchedEntityConfig[];
  SEARCH_QUERY: string;
  DROPBOX_FOLDER: string;
  PAGE_SIZE: number;
  MAX_PAGES: number;
  CALENDAR_NAME: string;
  RELEASE_START_HOUR: number;
  RELEASE_START_MINUTE: number;
  RELEASE_END_HOUR: number;
  RELEASE_END_MINUTE: number;
  LOCATION: string;
  EVENT_PREFIX: string;
  SKIP_EXISTING_EVENTS: boolean;
  ENABLE_DROPBOX_UPLOAD: boolean;
  DAILY_LOOKBACK_DAYS: number;
  LOG_SEPARATOR: string;
  LOG_SUB_SEPARATOR: string;
  ENABLE_EMAIL_NOTIFICATIONS: boolean;
  GRAMS_PER_ALCOHOL_PERCENT_AND_ML: number;
  GRAMS_PER_STANDARD_GLASS: number;
}

const WATCHED_ENTITIES: WatchedEntityConfig[] = [
  {
    id: 'stigbergets',
    searchQuery: 'stigberget',
    folderName: 'Stigbergets',
  },
];

const DEFAULT_ENTITY_ID = 'stigbergets';
const DEFAULT_SEARCH_QUERY = WATCHED_ENTITIES[0].searchQuery;
const DEFAULT_DROPBOX_FOLDER = '/Photos';
const DEFAULT_PAGE_SIZE = 30;
const DEFAULT_MAX_PAGES = 100;
const DEFAULT_CALENDAR_NAME = 'Stigbergets';
const DEFAULT_RELEASE_START_HOUR = 10;
const DEFAULT_RELEASE_START_MINUTE = 0;
const DEFAULT_RELEASE_END_HOUR = 19;
const DEFAULT_RELEASE_END_MINUTE = 0;
const DEFAULT_LOCATION = 'Systembolaget';
const DEFAULT_EVENT_PREFIX = '🍺 Release: ';
const DEFAULT_DAILY_LOOKBACK_DAYS = 7;
const DEFAULT_GRAMS_PER_ALCOHOL_PERCENT_AND_ML = 0.789;
const DEFAULT_GRAMS_PER_STANDARD_GLASS = 12;

export const CONFIG: Config = {
  API_URL: 'https://api-extern.systembolaget.se/sb-api-ecommerce/v1/productsearch/search',
  DEFAULT_ENTITY_ID,
  WATCHED_ENTITIES,
  SEARCH_QUERY: DEFAULT_SEARCH_QUERY,
  DROPBOX_FOLDER: DEFAULT_DROPBOX_FOLDER,
  PAGE_SIZE: DEFAULT_PAGE_SIZE,
  MAX_PAGES: DEFAULT_MAX_PAGES,
  CALENDAR_NAME: DEFAULT_CALENDAR_NAME,
  RELEASE_START_HOUR: DEFAULT_RELEASE_START_HOUR,
  RELEASE_START_MINUTE: DEFAULT_RELEASE_START_MINUTE,
  RELEASE_END_HOUR: DEFAULT_RELEASE_END_HOUR,
  RELEASE_END_MINUTE: DEFAULT_RELEASE_END_MINUTE,
  LOCATION: DEFAULT_LOCATION,
  EVENT_PREFIX: DEFAULT_EVENT_PREFIX,
  SKIP_EXISTING_EVENTS: true,
  ENABLE_DROPBOX_UPLOAD: true,
  DAILY_LOOKBACK_DAYS: DEFAULT_DAILY_LOOKBACK_DAYS,
  LOG_SEPARATOR: '========================================',
  LOG_SUB_SEPARATOR: '----------------------------------------',
  ENABLE_EMAIL_NOTIFICATIONS: true,
  GRAMS_PER_ALCOHOL_PERCENT_AND_ML: DEFAULT_GRAMS_PER_ALCOHOL_PERCENT_AND_ML,
  GRAMS_PER_STANDARD_GLASS: DEFAULT_GRAMS_PER_STANDARD_GLASS,
};

function getScriptProperties_(): GoogleAppsScript.Properties.Properties {
  return PropertiesService.getScriptProperties();
}

export function getApiKey_(): string {
  const apiKey = getScriptProperties_().getProperty('SYSTEMBOLAGET_API_KEY');
  if (!apiKey) {
    throw new Error(
      'Script Property "SYSTEMBOLAGET_API_KEY" is missing.\n\n' +
      'Go to Project Settings → Script Properties and add the API key there.'
    );
  }
  return apiKey.trim();
}

export function getDropboxAccessToken_(): string {
  const value = getScriptProperties_().getProperty('DROPBOX_ACCESS_TOKEN');
  if (!value) {
    throw new Error('Missing Script Property: DROPBOX_ACCESS_TOKEN');
  }
  return value.trim();
}

export function getDropboxFolder_(): string {
  const value = getScriptProperties_().getProperty('DROPBOX_FOLDER');
  return value ? value.trim() : CONFIG.DROPBOX_FOLDER;
}

export function getNotificationEmail_(): string {
  const email = getScriptProperties_().getProperty('NOTIFICATION_EMAIL');
  if (!email) {
    throw new Error(
      'Script Property "NOTIFICATION_EMAIL" is missing.\n\n' +
      'Go to Project Settings → Script Properties and add the notification email there.'
    );
  }
  return email.trim();
}

export function getWatchedEntities_(): WatchedEntityConfig[] {
  return CONFIG.WATCHED_ENTITIES;
}

export function resolveWatchedEntity_(entityOrQuery?: string): WatchedEntityConfig {
  const target = String(entityOrQuery || '').trim().toLowerCase();
  if (!target) {
    return (
      CONFIG.WATCHED_ENTITIES.find((entity) => entity.id === CONFIG.DEFAULT_ENTITY_ID) ||
      CONFIG.WATCHED_ENTITIES[0]
    );
  }

  const match = CONFIG.WATCHED_ENTITIES.find(
    (entity) =>
      entity.id.toLowerCase() === target ||
      entity.searchQuery.toLowerCase() === target ||
      entity.folderName.toLowerCase() === target
  );

  if (match) {
    return match;
  }

  return {
    id: target.replace(/[^a-z0-9]+/g, '-') || 'custom',
    searchQuery: entityOrQuery!.trim(),
    folderName: entityOrQuery!.trim(),
  };
}

export function validateConfig_(): void {
  getApiKey_();
  if (!CONFIG.API_URL) throw new Error('CONFIG.API_URL is missing.');
  if (!CONFIG.SEARCH_QUERY) throw new Error('CONFIG.SEARCH_QUERY is missing.');
  if (CONFIG.ENABLE_DROPBOX_UPLOAD) {
    getDropboxAccessToken_();
  }
  if (CONFIG.ENABLE_EMAIL_NOTIFICATIONS) {
    getNotificationEmail_();
  }
}