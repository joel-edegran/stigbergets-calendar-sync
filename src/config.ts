export interface WatchedEntityConfig {
  id: string;
  searchQuery: string;
  folderName: string;
  enabled: boolean;
  displayName?: string;
  eventPrefix?: string;
}

export const WATCHED_ENTITIES: WatchedEntityConfig[] = [
  {
    id: 'stigbergets',
    searchQuery: 'stigberget',
    folderName: 'Stigbergets',
    enabled: true,
  },
  {
		id: "ardbeg",
		searchQuery: "ardbeg",
		folderName: "Ardbeg",
		displayName: "Ardbeg",
    enabled: true,
	},
	{
		id: "big-peat",
		searchQuery: "big peat",
		folderName: "Big Peat",
		displayName: "Big Peat",
    enabled: true,
	}
];

export const TEST_SEARCH_QUERY = 'ardbeg';

export const CONFIG = {
  API_URL: 'https://api-extern.systembolaget.se/sb-api-ecommerce/v1/productsearch/search',
  WATCHED_ENTITIES,
  TEST_SEARCH_QUERY,
  DROPBOX_FOLDER: '/Photos',
  PAGE_SIZE: 30,
  MAX_PAGES: 100,
  CALENDAR_NAME: 'Systembolaget',
  RELEASE_START_HOUR: 10,
  RELEASE_START_MINUTE: 0,
  RELEASE_END_HOUR: 19,
  RELEASE_END_MINUTE: 0,
  LOCATION: 'Systembolaget',
  RELEASE_PREFIX: 'Release: ',
  DEFAULT_RELEASE_EMOJI: '🛒',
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
  return CONFIG.WATCHED_ENTITIES.filter((entity) => entity.enabled === true);
}

export function getEntityDisplayName_(entity: WatchedEntityConfig): string {
  return entity.displayName?.trim() || entity.folderName;
}

export function buildTestEntity_(searchQuery: string): WatchedEntityConfig {
  const trimmed = String(searchQuery || '').trim();
  if (!trimmed) {
    throw new Error('CONFIG.TEST_SEARCH_QUERY is empty.');
  }

  const matchedEntity = CONFIG.WATCHED_ENTITIES.find(
    (entity) =>
      entity.searchQuery.toLowerCase() === trimmed.toLowerCase() ||
      entity.id.toLowerCase() === trimmed.toLowerCase()
  );

  if (matchedEntity) {
    return {
      ...matchedEntity,
      searchQuery: trimmed,
      enabled: true,
    };
  }

  const normalizedLabel = trimmed
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

  return {
    id: trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'test-entity',
    searchQuery: trimmed,
    folderName: normalizedLabel,
    displayName: normalizedLabel,
    enabled: true,
  };
}

export function validateConfig_(options?: { requireDropbox?: boolean; requireEmail?: boolean }): void {
  getApiKey_();
  if (!CONFIG.API_URL) throw new Error('CONFIG.API_URL is missing.');

  const checkDropbox = options?.requireDropbox ?? CONFIG.ENABLE_DROPBOX_UPLOAD;
  if (checkDropbox) {
    getDropboxAccessToken_();
  }

  const checkEmail = options?.requireEmail ?? CONFIG.ENABLE_EMAIL_NOTIFICATIONS;
  if (checkEmail) {
    getNotificationEmail_();
  }
}