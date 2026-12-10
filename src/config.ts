export interface WatchedEntityConfig {
  id: string;
  searchQuery: string;
  folderName: string;
  displayName?: string;
  eventPrefix?: string;
}

export const WATCHED_ENTITIES: WatchedEntityConfig[] = [
  {
    id: 'stigbergets',
    searchQuery: 'stigberget',
    folderName: 'Stigbergets',
    displayName: 'Stigbergets',
  },
  {
    id: 'ardbeg',
    searchQuery: 'ardbeg',
    folderName: 'Ardbeg',
    displayName: 'Ardbeg',
  },
  {
    id: 'big-peat',
    searchQuery: 'big peat',
    folderName: 'Big Peat',
    displayName: 'Big Peat',
  },
];

const DEFAULT_ENTITY_ID = '';

function findDefaultEntity_(entities: WatchedEntityConfig[], defaultId: string): WatchedEntityConfig {
  const normalizedId = defaultId.trim().toLowerCase();
  if (!normalizedId) {
    return entities[0];
  }

  return entities.find((entity) => entity.id.toLowerCase() === normalizedId) ?? entities[0];
}

const defaultEntity = findDefaultEntity_(WATCHED_ENTITIES, DEFAULT_ENTITY_ID);

export const CONFIG = {
  API_URL: 'https://api-extern.systembolaget.se/sb-api-ecommerce/v1/productsearch/search',
  DEFAULT_ENTITY_ID,
  WATCHED_ENTITIES,
  SEARCH_QUERY: defaultEntity?.searchQuery ?? '',
  DROPBOX_FOLDER: '/Photos',
  PAGE_SIZE: 30,
  MAX_PAGES: 100,
  CALENDAR_NAME: 'Systembolaget',
  RELEASE_START_HOUR: 10,
  RELEASE_START_MINUTE: 0,
  RELEASE_END_HOUR: 19,
  RELEASE_END_MINUTE: 0,
  LOCATION: 'Systembolaget',
  EVENT_PREFIX: '🍺 Release: ',
  SKIP_EXISTING_EVENTS: true,
  ENABLE_DROPBOX_UPLOAD: true,
  DAILY_LOOKBACK_DAYS: 7,
  LOG_SEPARATOR: '========================================',
  LOG_SUB_SEPARATOR: '----------------------------------------',
  ENABLE_EMAIL_NOTIFICATIONS: true,
  GRAMS_PER_ALCOHOL_PERCENT_AND_ML: 0.789,
  GRAMS_PER_STANDARD_GLASS: 12,
};

function getScriptProperties_(): GoogleAppsScript.Properties.Properties {
  return PropertiesService.getScriptProperties();
}

export function getApiKey_(): string {
  const apiKey = getScriptProperties_().getProperty('SYSTEMBOLAGET_API_KEY');
  if (!apiKey) {
    throw new Error(
      'Script Property "SYSTEMBOLAGET_API_KEY" is missing.\n\nGo to Project Settings → Script Properties and add the API key there.'
    );
  }
  return apiKey.trim();
}

export function getDropboxAccessToken_(): string {
  const value = getScriptProperties_().getProperty('DROPBOX_ACCESS_TOKEN');
  if (!value) throw new Error('Missing Script Property: DROPBOX_ACCESS_TOKEN');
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
      'Script Property "NOTIFICATION_EMAIL" is missing.\n\nGo to Project Settings → Script Properties and add the notification email there.'
    );
  }
  return email.trim();
}

export function getWatchedEntities_(): WatchedEntityConfig[] {
  return CONFIG.WATCHED_ENTITIES;
}

export function getEntityDisplayName_(entity: WatchedEntityConfig): string {
  return entity.displayName?.trim() || entity.folderName;
}

export function resolveWatchedEntity_(entityOrQuery?: string): WatchedEntityConfig {
  const target = String(entityOrQuery || '').trim().toLowerCase();
  if (!target) {
    return (
      CONFIG.WATCHED_ENTITIES.find((entity) => entity.id === CONFIG.DEFAULT_ENTITY_ID) || CONFIG.WATCHED_ENTITIES[0]
    );
  }

  const match = CONFIG.WATCHED_ENTITIES.find(
    (entity) =>
      entity.id.toLowerCase() === target ||
      entity.searchQuery.toLowerCase() === target ||
      entity.folderName.toLowerCase() === target ||
      (entity.displayName && entity.displayName.toLowerCase() === target)
  );
  if (match) return match;

  const trimmed = String(entityOrQuery).trim();
  return {
    id: target.replace(/[^a-z0-9]+/g, '-') || 'custom',
    searchQuery: trimmed,
    folderName: trimmed,
  };
}

export function validateConfig_(): void {
  getApiKey_();
  if (!CONFIG.API_URL) throw new Error('CONFIG.API_URL is missing.');
  if (!CONFIG.SEARCH_QUERY) throw new Error('CONFIG.SEARCH_QUERY is missing.');
  if (CONFIG.ENABLE_DROPBOX_UPLOAD) getDropboxAccessToken_();
  if (CONFIG.ENABLE_EMAIL_NOTIFICATIONS) getNotificationEmail_();
}