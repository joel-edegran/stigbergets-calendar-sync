import { CONFIG, getApiKey } from './config';
import { SystembolagetProduct } from './types';

const HTTP_STATUS_OK = 200;
const HTTP_STATUS_REDIRECT = 300;
const HTTP_STATUS_TOO_MANY_REQUESTS = 429;
const HTTP_STATUS_SERVER_ERROR = 500;
const MAXIMUM_FETCH_ATTEMPTS = 4;
const RETRY_BACKOFF_MILLISECONDS = 2000;
const LOG_BODY_CHARACTER_LIMIT = 5000;
const LOG_JSON_CHARACTER_LIMIT = 10000;
const MONTH_INDEX_OFFSET = 1;
const NOT_FOUND_INDEX = -1;
const DEFAULT_USER_AGENT = 'Mozilla/5.0';

export interface ProductPageRequestOptions {
  pageSize?: number;
  extraParameters?: Record<string, string | number>;
}

export function isHttpSuccess(statusCode: number): boolean {
  return statusCode >= HTTP_STATUS_OK && statusCode < HTTP_STATUS_REDIRECT;
}

function isRetryableStatus(statusCode: number): boolean {
  return statusCode === HTTP_STATUS_TOO_MANY_REQUESTS || statusCode >= HTTP_STATUS_SERVER_ERROR;
}

export function firstNonEmpty(...values: unknown[]): string {
  for (const value of values) {
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

export function fetchProductPage(
  pageNumber: number,
  searchQuery: string,
  options?: ProductPageRequestOptions
): unknown {
  const parameters: Record<string, string | number> = {
    textQuery: searchQuery,
    page: pageNumber,
    pageSize: options?.pageSize ?? CONFIG.pageSize,
    sortBy: 'ProductLaunchDate',
    sortDirection: 'Ascending',
    ...(options?.extraParameters || {}),
  };

  const queryString = Object.keys(parameters)
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(parameters[key])}`)
    .join('&');

  const requestUrl = `${CONFIG.apiUrl}?${queryString}`;
  const requestOptions: GoogleAppsScript.URL_Fetch.URLFetchRequestOptions = {
    method: 'get',
    muteHttpExceptions: true,
    headers: {
      'Ocp-Apim-Subscription-Key': getApiKey(),
      Accept: 'application/json',
      'User-Agent': DEFAULT_USER_AGENT,
    },
  };

  for (let attempt = 1; attempt <= MAXIMUM_FETCH_ATTEMPTS; attempt++) {
    const response = UrlFetchApp.fetch(requestUrl, requestOptions);
    const statusCode = response.getResponseCode();
    const responseBody = response.getContentText();

    if (isHttpSuccess(statusCode)) {
      try {
        return JSON.parse(responseBody);
      } catch (_error) {
        throw new Error(
          `API response could not be parsed as JSON.\n\n${responseBody.substring(0, LOG_BODY_CHARACTER_LIMIT)}`
        );
      }
    }

    Logger.log(`API error HTTP ${statusCode} (attempt ${attempt}/${MAXIMUM_FETCH_ATTEMPTS})`);
    if (!isRetryableStatus(statusCode)) {
      throw new Error(
        `Systembolaget API returned HTTP ${statusCode}:\n\n${responseBody.substring(0, LOG_BODY_CHARACTER_LIMIT)}`
      );
    }

    Utilities.sleep(attempt * RETRY_BACKOFF_MILLISECONDS);
  }

  throw new Error('Systembolaget API could not be reached after multiple attempts.');
}

export function extractProducts(responseData: unknown): SystembolagetProduct[] {
  if (Array.isArray(responseData)) {
    return responseData;
  }

  const record = responseData as Record<string, unknown> | null | undefined;
  const nestedRecord = record?.data as Record<string, unknown> | undefined;
  const candidateList =
    record?.products ||
    record?.ProductSearchResults ||
    nestedRecord?.products ||
    nestedRecord?.ProductSearchResults;

  if (Array.isArray(candidateList)) {
    return candidateList;
  }

  throw new Error(
    `No product list found in API response.\n\n${JSON.stringify(responseData, null, 2).substring(0, LOG_JSON_CHARACTER_LIMIT)}`
  );
}

export function fetchAllProducts(searchQuery: string): SystembolagetProduct[] {
  const collectedProducts: SystembolagetProduct[] = [];
  const seenProductIdentifiers: Record<string, boolean> = {};

  for (let pageNumber = 1; pageNumber <= CONFIG.maxPages; pageNumber++) {
    Logger.log(`Fetching page ${pageNumber}...`);
    const pageProducts = extractProducts(fetchProductPage(pageNumber, searchQuery));
    Logger.log(`Page ${pageNumber}: ${pageProducts.length} products`);

    if (!pageProducts.length) {
      break;
    }

    let addedCount = 0;
    for (const product of pageProducts) {
      const productIdentifier =
        getProductNumber(product) || String(product.productId || product.ProductId || '');
      if (!productIdentifier || seenProductIdentifiers[productIdentifier]) {
        continue;
      }

      seenProductIdentifiers[productIdentifier] = true;
      collectedProducts.push(product);
      addedCount++;
    }

    const isPartialPage = pageProducts.length < CONFIG.pageSize;
    if (addedCount === 0 || isPartialPage) {
      break;
    }
  }

  return collectedProducts;
}

export function matchesSearchQuery(product: SystembolagetProduct, searchQuery: string): boolean {
  const normalizedQuery = String(searchQuery || '').trim().toLowerCase();
  if (!normalizedQuery) {
    return true;
  }

  const searchableValues = [
    product.productNameBold,
    product.productNameThin,
    product.producerName,
    product.taste,
    product.usage,
    product.customCategoryTitle,
  ];

  return searchableValues.some((value) => {
    if (value === null || value === undefined) {
      return false;
    }
    return String(value).toLowerCase().indexOf(normalizedQuery) !== NOT_FOUND_INDEX;
  });
}

export function getProductNumber(product: SystembolagetProduct): string {
  return firstNonEmpty(
    product.productNumber,
    product.ProductNumber,
    product.productNumberShort,
    product.ProductNumberShort
  );
}

export function getProductName(product: SystembolagetProduct): string {
  const boldName = firstNonEmpty(product.productNameBold, product.ProductNameBold, product.name);
  const thinName = getProductNameThin(product);

  if (boldName && thinName) {
    return `${boldName} - ${thinName}`;
  }

  return boldName || thinName || 'Unknown product';
}

export function getProducerName(product: SystembolagetProduct): string {
  return firstNonEmpty(product.producerName, product.ProducerName, product.producer, product.Producer);
}

export function getProductNameThin(product: SystembolagetProduct): string {
  return firstNonEmpty(
    product.productNameThin,
    product.ProductNameThin,
    product.nameThin,
    product.NameThin
  );
}

export function getLaunchDate(product: SystembolagetProduct): Date | null {
  const rawLaunchDate = firstNonEmpty(
    product.productLaunchDate,
    product.ProductLaunchDate,
    product.productLaunch,
    product.ProductLaunch
  );
  if (!rawLaunchDate) {
    return null;
  }

  const parsedDate = new Date(rawLaunchDate);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  const timeZone = Session.getScriptTimeZone();
  const year = Number(Utilities.formatDate(parsedDate, timeZone, 'yyyy'));
  const monthIndex = Number(Utilities.formatDate(parsedDate, timeZone, 'MM')) - MONTH_INDEX_OFFSET;
  const day = Number(Utilities.formatDate(parsedDate, timeZone, 'dd'));

  return new Date(year, monthIndex, day);
}

export function formatDate(date: Date | null): string {
  if (!date) {
    return 'MISSING';
  }
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}