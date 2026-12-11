import { firstNonEmpty } from './api';
import { ProductImageEntry, SystembolagetProduct } from './types';

const PREFERRED_IMAGE_EXTENSION = 'png';
const FALLBACK_IMAGE_SIZE = '800';
const FALLBACK_DATE_LABEL = '0000-00-00';
const MINIMUM_POSITIVE_SIZE = 0;
const SYSTEMBOLAGET_PRODUCT_IMAGE_CDN = 'https://product-cdn.systembolaget.se/productimages';
const FULL_DATE_FORMAT = 'yyyy-MM-dd';

function getFirstImage(product: SystembolagetProduct): ProductImageEntry | null {
  if (!Array.isArray(product.images) || product.images.length === 0) {
    return null;
  }
  return product.images[0];
}

function getHighestImageSize(sizesField?: string): string {
  if (!sizesField) {
    return FALLBACK_IMAGE_SIZE;
  }

  const positiveSizes = String(sizesField)
    .split(';')
    .map((part) => Number(part.trim()))
    .filter((size) => Number.isFinite(size) && size > MINIMUM_POSITIVE_SIZE);

  if (!positiveSizes.length) {
    return FALLBACK_IMAGE_SIZE;
  }

  return String(Math.max(...positiveSizes));
}

function resolveBaseImageUrl(product: SystembolagetProduct): string {
  const firstImage = getFirstImage(product);
  const directBaseUrl = firstNonEmpty(
    firstImage?.imageUrl,
    firstImage?.url,
    firstImage?.filePath,
    product.imageUrl,
    product.ImageUrl
  );

  if (directBaseUrl) {
    return directBaseUrl.replace(/\/+$/, '');
  }

  const imageProductIdentifier = firstNonEmpty(
    product.imageModules?.productId,
    product.productId,
    product.ProductId
  );
  if (!imageProductIdentifier) {
    return '';
  }

  return `${SYSTEMBOLAGET_PRODUCT_IMAGE_CDN}/${imageProductIdentifier}/${imageProductIdentifier}`;
}

export function resolveProductImageExtension(product: SystembolagetProduct): string {
  const availableExtensions = String(product.imageModules?.extensions || '')
    .split(';')
    .map((extension) => extension.trim().toLowerCase().replace(/^\.+/, ''))
    .filter(Boolean);

  if (availableExtensions.includes(PREFERRED_IMAGE_EXTENSION)) {
    return PREFERRED_IMAGE_EXTENSION;
  }

  if (availableExtensions.length > 0) {
    return availableExtensions[0];
  }

  const firstImage = getFirstImage(product);
  return firstNonEmpty(firstImage?.fileType, product.imageFileType, PREFERRED_IMAGE_EXTENSION)
    .toLowerCase()
    .replace(/^\.+/, '');
}

export function resolveProductImageUrl(product: SystembolagetProduct): string {
  const baseUrl = resolveBaseImageUrl(product);
  if (!baseUrl) {
    return '';
  }

  const hasFileExtension = /\.[a-z0-9]+$/i.test(baseUrl);
  if (hasFileExtension) {
    return baseUrl;
  }

  const highestSize = getHighestImageSize(product.imageModules?.sizes);
  const extension = resolveProductImageExtension(product);
  return `${baseUrl}_${highestSize}.${extension}`;
}

export function sanitizeDisplaySegment(value: string | null | undefined): string {
  return String(value || '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatLaunchDateLabel(launchDate: Date | null): string {
  if (!launchDate || Number.isNaN(launchDate.getTime())) {
    return FALLBACK_DATE_LABEL;
  }
  return Utilities.formatDate(launchDate, Session.getScriptTimeZone(), FULL_DATE_FORMAT);
}

function extractImageVariantName(imageUrl: string, fallbackExtension: string): string {
  const cleanExtension =
    String(fallbackExtension || PREFERRED_IMAGE_EXTENSION)
      .trim()
      .toLowerCase()
      .replace(/^\.+/, '') || PREFERRED_IMAGE_EXTENSION;

  const urlWithoutQuery = String(imageUrl || '').split('?')[0];
  const rawFileName = urlWithoutQuery.split('/').pop() || '';
  const cleanedFileName = sanitizeDisplaySegment(rawFileName);

  if (!cleanedFileName) {
    return `product-image.${cleanExtension}`;
  }

  if (/\.[a-z0-9]+$/i.test(cleanedFileName)) {
    return cleanedFileName;
  }

  return `${cleanedFileName}.${cleanExtension}`;
}

export function buildProductImageFileName(
  launchDate: Date | null,
  producerName: string,
  productNameThin: string,
  imageUrl: string,
  extension: string
): string {
  const dateLabel = formatLaunchDateLabel(launchDate);
  const producerSegment = sanitizeDisplaySegment(producerName);
  const titleSegment = sanitizeDisplaySegment(productNameThin);
  const variantSegment = extractImageVariantName(imageUrl, extension);

  return [dateLabel, producerSegment, titleSegment, variantSegment].filter(Boolean).join(' - ');
}