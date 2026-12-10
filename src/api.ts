import { CONFIG, getApiKey_ } from './config';

const PREFERRED_IMAGE_EXTENSION = 'png';
const FALLBACK_IMAGE_SIZE = '800';
const SYSTEMBOLAGET_PRODUCT_IMAGE_CDN = 'https://product-cdn.systembolaget.se/productimages';
const HTTP_STATUS_OK = 200;
const HTTP_STATUS_REDIRECT = 300;
const HTTP_STATUS_TOO_MANY_REQUESTS = 429;
const HTTP_STATUS_SERVER_ERROR = 500;
const MAX_FETCH_ATTEMPTS = 4;
const RETRY_BACKOFF_MS = 2000;
const LOG_BODY_LIMIT = 5000;
const LOG_JSON_LIMIT = 10000;
const USER_AGENT = 'Mozilla/5.0';

interface ProductImageModule {
  productId?: string;
  sizes?: string;
  extensions?: string;
}

export interface SystembolagetProduct {
  productNumber?: string;
  productNumberShort?: string;
  productNameBold?: string;
  name?: string;
  productNameThin?: string;
  nameThin?: string;
  producerName?: string;
  producer?: string;
  productLaunchDate?: string;
  productLaunch?: string;
  taste?: string;
  tasteDescription?: string;
  tasteAndUsage?: string;
  usage?: string;
  customCategoryTitle?: string;
  categoryLevel1?: string;
  categoryLevel2?: string;
  categoryLevel3?: string;
  categoryLevel4?: string;
  priceInclVat?: number;
  price?: number;
  bottleText?: string;
  packaging?: string;
  packageType?: string;
  volumeText?: string;
  volume?: number;
  alcoholPercentage?: number;
  alcohol?: number;
  standardGlasses?: number;
  standardGlass?: number;
  productUrl?: string;
  url?: string;
  productId?: string | number;
  images?: Array<{ imageUrl?: string; url?: string; filePath?: string; fileType?: string }>;
  imageModules?: ProductImageModule;
  [key: string]: any;
}

export function isHttpSuccess_(statusCode: number): boolean {
  return statusCode >= HTTP_STATUS_OK && statusCode < HTTP_STATUS_REDIRECT;
}

function isRetryableStatus_(statusCode: number): boolean {
  return statusCode === HTTP_STATUS_TOO_MANY_REQUESTS || statusCode >= HTTP_STATUS_SERVER_ERROR;
}

function getFirstImage_(
  product: SystembolagetProduct
): { imageUrl?: string; url?: string; filePath?: string; fileType?: string } | null {
  if (!Array.isArray(product.images) || product.images.length === 0) return null;
  return product.images[0];
}

function getHighestImageSize_(sizesField?: string): string {
  if (!sizesField) return FALLBACK_IMAGE_SIZE;

  const positiveSizes = String(sizesField)
    .split(';')
    .map((part) => Number(part.trim()))
    .filter((size) => Number.isFinite(size) && size > 0);

  if (!positiveSizes.length) return FALLBACK_IMAGE_SIZE;
  return String(Math.max(...positiveSizes));
}

function resolveBaseImageUrl_(product: SystembolagetProduct): string {
  const firstImage = getFirstImage_(product);
  const directBaseUrl = firstNonEmpty_(
    firstImage?.imageUrl,
    firstImage?.url,
    firstImage?.filePath,
    product.imageUrl,
    product.ImageUrl
  );

  if (directBaseUrl) return directBaseUrl.replace(/\/+$/, '');

  const imageProductId = firstNonEmpty_(product.imageModules?.productId, product.productId, product.ProductId);
  if (!imageProductId) return '';

  return `${SYSTEMBOLAGET_PRODUCT_IMAGE_CDN}/${imageProductId}/${imageProductId}`;
}

export function getProductImageExtension_(product: SystembolagetProduct): string {
  const availableExtensions = String(product.imageModules?.extensions || '')
    .split(';')
    .map((ext) => ext.trim().toLowerCase().replace(/^\.+/, ''))
    .filter(Boolean);

  if (availableExtensions.includes(PREFERRED_IMAGE_EXTENSION)) {
    return PREFERRED_IMAGE_EXTENSION;
  }

  if (availableExtensions.length > 0) {
    return availableExtensions[0];
  }

  const firstImage = getFirstImage_(product);
  return firstNonEmpty_(firstImage?.fileType, product.imageFileType, PREFERRED_IMAGE_EXTENSION)
    .toLowerCase()
    .replace(/^\.+/, '');
}

export function getProductImageUrl_(product: SystembolagetProduct): string {
  const baseUrl = resolveBaseImageUrl_(product);
  if (!baseUrl) return '';

  const hasFileExtension = /\.[a-z0-9]+$/i.test(baseUrl);
  if (hasFileExtension) return baseUrl;

  const highestSize = getHighestImageSize_(product.imageModules?.sizes);
  const extension = getProductImageExtension_(product);
  return `${baseUrl}_${highestSize}.${extension}`;
}

export function fetchProductPage_(
  page: number,
  extraParams?: Record<string, string | number>,
  searchQuery: string = CONFIG.SEARCH_QUERY
): any {
  const params: Record<string, string | number> = {
    textQuery: searchQuery,
    page: page,
    pageSize: CONFIG.PAGE_SIZE,
    sortBy: 'ProductLaunchDate',
    sortDirection: 'Ascending',
    ...(extraParams || {}),
  };

  const query = Object.keys(params)
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
    .join('&');

  const url = `${CONFIG.API_URL}?${query}`;
  const options: GoogleAppsScript.URL_Fetch.URLFetchRequestOptions = {
    method: 'get',
    muteHttpExceptions: true,
    headers: {
      'Ocp-Apim-Subscription-Key': getApiKey_(),
      'Accept': 'application/json',
      'User-Agent': USER_AGENT,
    },
  };

  for (let attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt++) {
    const response = UrlFetchApp.fetch(url, options);
    const code = response.getResponseCode();
    const body = response.getContentText();

    if (isHttpSuccess_(code)) {
      try {
        return JSON.parse(body);
      } catch (_error) {
        throw new Error(`API response could not be parsed as JSON.\n\n${body.substring(0, LOG_BODY_LIMIT)}`);
      }
    }

    Logger.log(`API error HTTP ${code} (attempt ${attempt}/${MAX_FETCH_ATTEMPTS})`);
    if (!isRetryableStatus_(code)) {
      throw new Error(`Systembolaget API returned HTTP ${code}:\n\n${body.substring(0, LOG_BODY_LIMIT)}`);
    }

    Utilities.sleep(attempt * RETRY_BACKOFF_MS);
  }

  throw new Error('Systembolaget API could not be reached after multiple attempts.');
}

export function extractProducts_(response: any): SystembolagetProduct[] {
  if (Array.isArray(response)) return response;

  const productsList =
    response?.products ||
    response?.ProductSearchResults ||
    response?.data?.products ||
    response?.data?.ProductSearchResults;
  if (Array.isArray(productsList)) return productsList;

  throw new Error(
    `No product list found in API response.\n\n${JSON.stringify(response, null, 2).substring(0, LOG_JSON_LIMIT)}`
  );
}

export function fetchAllProducts_(searchQuery: string = CONFIG.SEARCH_QUERY): SystembolagetProduct[] {
  const allProducts: SystembolagetProduct[] = [];
  const seenProducts: Record<string, boolean> = {};

  for (let page = 1; page <= CONFIG.MAX_PAGES; page++) {
    Logger.log(`Fetching page ${page}...`);
    const products = extractProducts_(fetchProductPage_(page, undefined, searchQuery));
    Logger.log(`Page ${page}: ${products.length} products`);

    if (!products.length) break;

    let newProductsCount = 0;
    for (const product of products) {
      const productId = getProductNumber_(product) || String(product.productId || product.ProductId || '');
      if (!productId || seenProducts[productId]) continue;

      seenProducts[productId] = true;
      allProducts.push(product);
      newProductsCount++;
    }

    if (newProductsCount === 0 || products.length < CONFIG.PAGE_SIZE) break;
  }

  return allProducts;
}

export function matchesSearchQueryProduct_(
  product: SystembolagetProduct,
  searchQuery: string = CONFIG.SEARCH_QUERY
): boolean {
  const searchTerm = String(searchQuery || '').trim().toLowerCase();
  if (!searchTerm) return true;

  const searchableFields = [
    product.productNameBold,
    product.productNameThin,
    product.producerName,
    product.taste,
    product.usage,
    product.customCategoryTitle,
  ];

  return searchableFields.some((value) => {
    if (value === null || value === undefined) return false;
    return String(value).toLowerCase().indexOf(searchTerm) !== -1;
  });
}

export function getProductNumber_(product: SystembolagetProduct): string {
  return String(
    product.productNumber ||
    product.ProductNumber ||
    product.productNumberShort ||
    product.ProductNumberShort ||
    ''
  ).trim();
}

export function getProductName_(product: SystembolagetProduct): string {
  const bold = String(product.productNameBold || product.ProductNameBold || product.name || '').trim();
  const thin = String(product.productNameThin || product.ProductNameThin || product.nameThin || '').trim();

  if (bold && thin) return `${bold} - ${thin}`;
  return bold || thin || 'Unknown product';
}

export function getProducerName_(product: SystembolagetProduct): string {
  return firstNonEmpty_(product.producerName, product.ProducerName, product.producer, product.Producer);
}

export function getProductNameThin_(product: SystembolagetProduct): string {
  return firstNonEmpty_(product.productNameThin, product.ProductNameThin, product.nameThin, product.NameThin);
}

export function getLaunchDate_(product: SystembolagetProduct): Date | null {
  const rawDate =
    product.productLaunchDate || product.ProductLaunchDate || product.productLaunch || product.ProductLaunch || null;
  if (!rawDate) return null;

  const date = new Date(rawDate);
  if (isNaN(date.getTime())) return null;

  const timezone = Session.getScriptTimeZone();
  const year = Number(Utilities.formatDate(date, timezone, 'yyyy'));
  const month = Number(Utilities.formatDate(date, timezone, 'MM')) - 1;
  const day = Number(Utilities.formatDate(date, timezone, 'dd'));

  return new Date(year, month, day);
}

export function formatDate_(date: Date | null): string {
  if (!date) return 'MISSING';
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

export function firstNonEmpty_(...values: any[]): string {
  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}