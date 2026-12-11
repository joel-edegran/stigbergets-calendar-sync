import { CONFIG, getDropboxCredentials } from './config';

const HTTP_SUCCESS_MIN = 200;
const HTTP_SUCCESS_MAX_EXCLUSIVE = 300;
const MINIMUM_VALID_SECONDS = 0;

interface RefreshedTokenResult {
  accessToken: string;
  expiresInSeconds: number;
}

export interface DropboxTokenRequestOptions {
  isForceRefresh?: boolean;
}

function requestRefreshedDropboxToken(): RefreshedTokenResult {
  const { refreshToken, appKey, appSecret } = getDropboxCredentials();

  const response = UrlFetchApp.fetch(CONFIG.dropboxTokenUrl, {
    method: 'post',
    muteHttpExceptions: true,
    payload: {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: appKey,
      client_secret: appSecret,
    },
  });

  const statusCode = response.getResponseCode();
  const bodyText = response.getContentText();
  const isSuccess = statusCode >= HTTP_SUCCESS_MIN && statusCode < HTTP_SUCCESS_MAX_EXCLUSIVE;
  if (!isSuccess) {
    throw new Error(`Dropbox token refresh failed with HTTP ${statusCode}: ${bodyText}`);
  }

  const parsedPayload = JSON.parse(bodyText);
  const accessToken = String(parsedPayload.access_token || '').trim();
  if (!accessToken) {
    throw new Error('Dropbox token response did not include an access_token.');
  }

  const rawExpiresIn = Number(parsedPayload.expires_in);
  const hasValidExpiry = Number.isFinite(rawExpiresIn) && rawExpiresIn > MINIMUM_VALID_SECONDS;
  const expiresInSeconds = hasValidExpiry ? rawExpiresIn : CONFIG.dropboxTokenCacheSeconds;

  return { accessToken, expiresInSeconds };
}

export function getDropboxAccessToken(options?: DropboxTokenRequestOptions): string {
  const isForceRefresh = options?.isForceRefresh === true;
  const cache = CacheService.getScriptCache();

  if (!isForceRefresh) {
    const cachedToken = cache.get(CONFIG.dropboxTokenCacheKey);
    if (cachedToken) {
      return cachedToken.trim();
    }
  }

  const { accessToken, expiresInSeconds } = requestRefreshedDropboxToken();
  const rawTtlSeconds = expiresInSeconds - CONFIG.dropboxTokenRefreshBufferSeconds;
  const clampedTtlSeconds = Math.max(CONFIG.minimumCacheTtlSeconds, rawTtlSeconds);
  const cacheTtlSeconds = Math.min(clampedTtlSeconds, CONFIG.maximumCacheTtlSeconds);

  cache.put(CONFIG.dropboxTokenCacheKey, accessToken, cacheTtlSeconds);
  return accessToken;
}