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
    displayName: 'Stigbergets',
    enabled: true,
  },
  {
    id: 'ardbeg',
    searchQuery: 'ardbeg',
    folderName: 'Ardbeg',
    displayName: 'Ardbeg',
    enabled: true,
  },
  {
    id: 'big-peat',
    searchQuery: 'big peat',
    folderName: 'Big Peat',
    displayName: 'Big Peat',
    enabled: true,
  },
];

export const IMAGE_IMPORT_ENTITIES: WatchedEntityConfig[] = [
  {
    id: 'stigbergets',
    searchQuery: 'stigberget',
    folderName: 'Stigbergets',
    enabled: true,
  },
  {
    id: 'ardbeg',
    searchQuery: 'ardbeg',
    folderName: 'Ardbeg',
    displayName: 'Ardbeg',
    enabled: false,
  },
  {
    id: 'big-peat',
    searchQuery: 'big peat',
    folderName: 'Big Peat',
    displayName: 'Big Peat',
    enabled: false,
  },
];

export const TEST_SEARCH_QUERY = 'ardbeg';

export const CONFIG = {
  API_URL: 'https://api-extern.systembolaget.se/sb-api-ecommerce/v1/productsearch/search',
  DROPBOX_TOKEN_URL: 'https://api.dropboxapi.com/oauth2/token',
  DROPBOX_TOKEN_CACHE_KEY: 'DROPBOX_CACHED_ACCESS_TOKEN',
  DROPBOX_TOKEN_CACHE_SECONDS: 10800,
  DROPBOX_TOKEN_REFRESH_BUFFER_SECONDS: 300,
  WATCHED_ENTITIES,
  IMAGE_IMPORT_ENTITIES,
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

function getRequiredDropboxOAuthConfig_(): {
  refreshToken: string;
  appKey: string;
  appSecret: string;
} {
  const props = getScriptProperties_();
  const refreshToken = (props.getProperty('DROPBOX_REFRESH_TOKEN') || '').trim();
  const appKey = (props.getProperty('DROPBOX_APP_KEY') || '').trim();
  const appSecret = (props.getProperty('DROPBOX_APP_SECRET') || '').trim();

  if (!refreshToken || !appKey || !appSecret) {
    throw new Error(
      'Missing Dropbox OAuth Script Properties. Set DROPBOX_REFRESH_TOKEN, DROPBOX_APP_KEY, and DROPBOX_APP_SECRET.'
    );
  }

  return { refreshToken, appKey, appSecret };
}

function requestRefreshedDropboxToken_(): { accessToken: string; expiresInSeconds: number } {
  const { refreshToken, appKey, appSecret } = getRequiredDropboxOAuthConfig_();

  const response = UrlFetchApp.fetch(CONFIG.DROPBOX_TOKEN_URL, {
    method: 'post',
    muteHttpExceptions: true,
    payload: {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: appKey,
      client_secret: appSecret,
    },
  });

  const code = response.getResponseCode();
  const bodyText = response.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error(`Dropbox token refresh failed with HTTP ${code}: ${bodyText}`);
  }

  const parsed = JSON.parse(bodyText);
  const accessToken = String(parsed.access_token || '').trim();
  if (!accessToken) {
    throw new Error('Dropbox token response did not include an access_token.');
  }

  const rawExpiresIn = Number(parsed.expires_in);
  const expiresInSeconds = Number.isFinite(rawExpiresIn) && rawExpiresIn > 0
    ? rawExpiresIn
    : CONFIG.DROPBOX_TOKEN_CACHE_SECONDS;

  return { accessToken, expiresInSeconds };
}

export function getDropboxAccessToken_(forceRefresh = false): string {
  const cache = CacheService.getScriptCache();

  if (!forceRefresh) {
    const cachedToken = cache.get(CONFIG.DROPBOX_TOKEN_CACHE_KEY);
    if (cachedToken) {
      return cachedToken.trim();
    }
  }

  const { accessToken, expiresInSeconds } = requestRefreshedDropboxToken_();
  const ttlSeconds = Math.max(60, expiresInSeconds - CONFIG.DROPBOX_TOKEN_REFRESH_BUFFER_SECONDS);
  cache.put(CONFIG.DROPBOX_TOKEN_CACHE_KEY, accessToken, Math.min(ttlSeconds, 21600));

  return accessToken;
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

export function getImageImportEntities_(): WatchedEntityConfig[] {
  return CONFIG.IMAGE_IMPORT_ENTITIES.filter((entity) => entity.enabled === true);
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
    getRequiredDropboxOAuthConfig_();
  }

  const checkEmail = options?.requireEmail ?? CONFIG.ENABLE_EMAIL_NOTIFICATIONS;
  if (checkEmail) {
    getNotificationEmail_();
  }
}