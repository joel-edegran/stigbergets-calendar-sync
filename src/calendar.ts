import {
  formatDate,
  getLaunchDate,
  getProducerName,
  getProductName,
  getProductNameThin,
  getProductNumber,
} from './api';
import { CONFIG, getEntityDisplayName } from './config';
import { SystembolagetProduct, WatchedEntityConfig } from './types';

interface CategoryEmojiMapping {
  emoji: string;
  keywords: string[];
}

const CATEGORY_EMOJI_MAPPINGS: CategoryEmojiMapping[] = [
  {
    emoji: '🍾',
    keywords: [
      'mousserande',
      'champagne',
      'cava',
      'prosecco',
      'crémant',
      'cremant',
      'sekt',
      'pét-nat',
      'pet nat',
    ],
  },
  {
    emoji: '🍺',
    keywords: ['öl', 'ale', 'lager', 'ipa', 'stout', 'porter', 'pilsner', 'suröl'],
  },
  {
    emoji: '🥃',
    keywords: [
      'sprit',
      'whisky',
      'whiskey',
      'gin',
      'vodka',
      'rom',
      'konjak',
      'cognac',
      'armagnac',
      'calvados',
      'tequila',
      'mezcal',
      'likör',
      'akvavit',
      'snaps',
      'bitter',
      'punsch',
      'grappa',
      'eau-de-vie',
    ],
  },
  {
    emoji: '🍷',
    keywords: [
      'vin',
      'rött',
      'vitt',
      'rosé',
      'rose',
      'starkvin',
      'portvin',
      'sherry',
      'madeira',
      'vermouth',
      'glögg',
    ],
  },
  {
    emoji: '🍏',
    keywords: ['cider', 'blanddryck'],
  },
  {
    emoji: '🥤',
    keywords: ['alkoholfritt'],
  },
];

const CATEGORY_URL_SLUG_BY_LEVEL_ONE: Record<string, string> = {
  vin: 'vin',
  sprit: 'sprit',
};

const PERCENTAGE_DIVISOR = 100;
const ZERO_VALUE = 0;
const PRICE_DECIMALS = 2;
const STANDARD_GLASS_DECIMALS = 1;
const NOT_FOUND_INDEX = -1;
const FIRST_CALENDAR_INDEX = 0;
const NEXT_DAY_OFFSET = 1;

function matchesAnyKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => {
    const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const keywordPattern = new RegExp(`(^|[^a-zåäöé])${escapedKeyword}([^a-zåäöé]|$)`, 'i');
    return keywordPattern.test(text);
  });
}

export function getBeverageEmoji(product: SystembolagetProduct): string {
  const categoryText = [
    product.categoryLevel1,
    product.categoryLevel2,
    product.categoryLevel3,
    product.categoryLevel4,
    product.customCategoryTitle,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const matchedMapping = CATEGORY_EMOJI_MAPPINGS.find((mapping) =>
    matchesAnyKeyword(categoryText, mapping.keywords)
  );
  return matchedMapping ? matchedMapping.emoji : CONFIG.defaultReleaseEmoji;
}

export function getEventTitle(product: SystembolagetProduct, entity?: WatchedEntityConfig): string {
  const productName = getProductName(product);
  if (entity?.eventPrefix) {
    return `${entity.eventPrefix}${productName}`;
  }

  const emoji = getBeverageEmoji(product);
  return `${emoji} ${CONFIG.releasePrefix}${productName}`;
}

export function getOrCreateCalendar(): GoogleAppsScript.Calendar.Calendar {
  const calendarName = CONFIG.calendarName;
  const matchingCalendars = CalendarApp.getCalendarsByName(calendarName);
  if (matchingCalendars.length > ZERO_VALUE) {
    return matchingCalendars[FIRST_CALENDAR_INDEX];
  }

  Logger.log(`Calendar "${calendarName}" does not exist. Creating it.`);
  return CalendarApp.createCalendar(calendarName);
}

export function createEventMarker(productNumber: string, date: Date | null): string {
  return `[SB-CALENDAR:${productNumber}:${formatDate(date)}]`;
}

export function doesEventExist(
  calendar: GoogleAppsScript.Calendar.Calendar | null,
  date: Date,
  marker: string
): boolean {
  if (!calendar) {
    return false;
  }

  const dayStart = new Date(date);
  dayStart.setHours(ZERO_VALUE, ZERO_VALUE, ZERO_VALUE, ZERO_VALUE);

  const dayEnd = new Date(date);
  dayEnd.setDate(dayEnd.getDate() + NEXT_DAY_OFFSET);
  dayEnd.setHours(ZERO_VALUE, ZERO_VALUE, ZERO_VALUE, ZERO_VALUE);

  return calendar
    .getEvents(dayStart, dayEnd)
    .some((event) => (event.getDescription() || '').indexOf(marker) !== NOT_FOUND_INDEX);
}

export interface CreateCalendarEventRequest {
  calendar: GoogleAppsScript.Calendar.Calendar | null;
  product: SystembolagetProduct;
  launchDate: Date;
  entity?: WatchedEntityConfig;
  isDryRun?: boolean;
}

export function createCalendarEvent(request: CreateCalendarEventRequest): void {
  const isDryRun = request.isDryRun === true;
  const productNumber = getProductNumber(request.product);
  const eventTitle = getEventTitle(request.product, request.entity);

  const eventStart = new Date(request.launchDate);
  eventStart.setHours(
    CONFIG.releaseStartHour,
    CONFIG.releaseStartMinute,
    ZERO_VALUE,
    ZERO_VALUE
  );

  const eventEnd = new Date(request.launchDate);
  eventEnd.setHours(
    CONFIG.releaseEndHour,
    CONFIG.releaseEndMinute,
    ZERO_VALUE,
    ZERO_VALUE
  );

  if (isDryRun) {
    Logger.log(
      `[DRY-RUN] WOULD CREATE EVENT: ${formatDate(request.launchDate)} ${eventTitle} (${productNumber})`
    );
    return;
  }

  if (!request.calendar) {
    throw new Error('Calendar instance is missing for live event creation.');
  }

  request.calendar.createEvent(eventTitle, eventStart, eventEnd, {
    location: CONFIG.location,
    description: buildEventDescription(request.product, request.entity),
  });

  Logger.log(`CREATED: ${formatDate(request.launchDate)} ${eventTitle} (${productNumber})`);
}

function buildEventDescription(
  product: SystembolagetProduct,
  entity?: WatchedEntityConfig
): string {
  const lines: string[] = [];

  const displayName = entity ? getEntityDisplayName(entity) : '';
  const producerName = getProducerName(product) || displayName;
  if (producerName) {
    lines.push(producerName);
  }

  const thinName = getProductNameThin(product);
  if (thinName) {
    lines.push(thinName);
  }

  if (producerName || thinName) {
    lines.push('');
  }

  const categoryLabel = getProductCategory(product);
  if (categoryLabel) {
    lines.push(categoryLabel, '');
  }

  const priceLabel = getFormattedPrice(product);
  if (priceLabel) {
    lines.push(`${priceLabel} kr`);
  }

  const productNumber = getProductNumber(product);
  if (productNumber) {
    lines.push(`No. ${productNumber}`);
  }

  const packageLabel = getPackageDescription(product);
  if (packageLabel) {
    lines.push(packageLabel);
  }

  const alcoholLabel = getFormattedAlcohol(product);
  if (alcoholLabel) {
    lines.push(`${alcoholLabel} % vol.`);
  }

  const standardGlassesLabel = getFormattedStandardGlasses(product);
  if (standardGlassesLabel) {
    lines.push(`${standardGlassesLabel} standard glasses`);
  }

  lines.push('');

  const tasteDescription = getTasteDescription(product);
  if (tasteDescription) {
    lines.push(tasteDescription, '');
  }

  const usageDescription = getUsageDescription(product);
  if (usageDescription) {
    lines.push(usageDescription, '');
  }

  const productUrl = getProductUrl(product);
  if (productUrl) {
    lines.push(productUrl);
  }

  lines.push('', createEventMarker(productNumber, getLaunchDate(product)));
  return lines.join('\n');
}

export function getProductCategory(product: SystembolagetProduct): string {
  return [
    product.categoryLevel1,
    product.categoryLevel2,
    product.categoryLevel3,
    product.categoryLevel4,
  ]
    .map((level) => (level ? String(level).trim() : ''))
    .filter(Boolean)
    .join(' > ');
}

function getFormattedPrice(product: SystembolagetProduct): string {
  const rawPrice = product.priceInclVat ?? product.PriceInclVat ?? product.price ?? product.Price;
  if (rawPrice === null || rawPrice === undefined) {
    return '';
  }

  const trimmedPrice = String(rawPrice).trim();
  if (!trimmedPrice) {
    return '';
  }

  const numericPrice = Number(trimmedPrice);
  if (!Number.isFinite(numericPrice)) {
    return trimmedPrice;
  }

  return numericPrice.toFixed(PRICE_DECIMALS).replace('.', ',');
}

function getPackageDescription(product: SystembolagetProduct): string {
  const packaging = String(
    product.bottleText || product.BottleText || product.packaging || product.Packaging || ''
  ).trim();
  const volumeText = String(product.volumeText || product.VolumeText || '').trim();
  const rawVolume = Number(product.volume || product.Volume || ZERO_VALUE);
  const volumeLabel = volumeText || (rawVolume > ZERO_VALUE ? `${rawVolume} ml` : '');

  if (packaging && volumeLabel) {
    return `${packaging} ${volumeLabel}`;
  }

  return packaging || volumeLabel;
}

function getFormattedAlcohol(product: SystembolagetProduct): string {
  const rawAlcohol =
    product.alcoholPercentage ?? product.AlcoholPercentage ?? product.alcohol ?? product.Alcohol ?? null;
  if (rawAlcohol === null || rawAlcohol === undefined || String(rawAlcohol).trim() === '') {
    return '';
  }

  const numericAlcohol = Number(rawAlcohol);
  if (!Number.isFinite(numericAlcohol)) {
    return String(rawAlcohol);
  }

  return String(numericAlcohol).replace('.', ',');
}

function getFormattedStandardGlasses(product: SystembolagetProduct): string {
  const rawGlasses =
    product.standardGlasses ??
    product.StandardGlasses ??
    product.standardGlass ??
    product.StandardGlass ??
    null;

  if (rawGlasses !== null && rawGlasses !== undefined && String(rawGlasses).trim() !== '') {
    const numericGlasses = Number(rawGlasses);
    return Number.isFinite(numericGlasses)
      ? numericGlasses.toFixed(STANDARD_GLASS_DECIMALS).replace('.', ',')
      : String(rawGlasses);
  }

  const alcoholPercentage = Number(product.alcoholPercentage ?? product.AlcoholPercentage ?? ZERO_VALUE);
  const volumeMilliliters = Number(product.volume ?? product.Volume ?? ZERO_VALUE);
  if (!alcoholPercentage || !volumeMilliliters) {
    return '';
  }

  const totalAlcoholGrams =
    volumeMilliliters *
    (alcoholPercentage / PERCENTAGE_DIVISOR) *
    CONFIG.gramsPerAlcoholPercentAndMl;
  const calculatedGlasses = totalAlcoholGrams / CONFIG.gramsPerStandardGlass;

  return calculatedGlasses.toFixed(STANDARD_GLASS_DECIMALS).replace('.', ',');
}

function getTasteDescription(product: SystembolagetProduct): string {
  return String(
    product.taste || product.Taste || product.tasteDescription || product.TasteDescription || ''
  ).trim();
}

function getUsageDescription(product: SystembolagetProduct): string {
  return String(product.usage || product.Usage || '').trim();
}

function getUrlCategorySlug(product: SystembolagetProduct): string {
  const normalizedLevelOne = String(product.categoryLevel1 || '').trim().toLowerCase();
  if (CATEGORY_URL_SLUG_BY_LEVEL_ONE[normalizedLevelOne]) {
    return CATEGORY_URL_SLUG_BY_LEVEL_ONE[normalizedLevelOne];
  }
  if (normalizedLevelOne.includes('cider')) {
    return 'cider-blanddrycker';
  }
  if (normalizedLevelOne.includes('alkoholfritt')) {
    return 'alkoholfritt';
  }
  return 'ol';
}

function slugifyText(inputText: string): string {
  return String(inputText)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/å/g, 'a')
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getProductUrl(product: SystembolagetProduct): string {
  const directUrl = String(
    product.productUrl || product.ProductUrl || product.url || product.Url || ''
  ).trim();
  if (directUrl) {
    return directUrl;
  }

  const productNumber = getProductNumber(product);
  if (!productNumber) {
    return '';
  }

  const categorySlug = getUrlCategorySlug(product);
  const productSlug = slugifyText(getProductName(product));
  return `https://www.systembolaget.se/produkt/${categorySlug}/${productSlug}-${encodeURIComponent(productNumber)}/`;
}