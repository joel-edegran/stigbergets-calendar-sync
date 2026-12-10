import { CONFIG, WatchedEntityConfig, getEntityDisplayName_ } from './config';
import {
  SystembolagetProduct,
  getProductName_,
  getProductNumber_,
  getProducerName_,
  getProductNameThin_,
  getLaunchDate_,
  formatDate_,
} from './api';

const SPARKLING_KEYWORDS = [
  'mousserande',
  'champagne',
  'cava',
  'prosecco',
  'crémant',
  'cremant',
  'sekt',
  'pét-nat',
  'pet nat',
];
const BEER_KEYWORDS = ['öl', 'ale', 'lager', 'ipa', 'stout', 'porter', 'pilsner', 'suröl'];
const SPIRITS_KEYWORDS = [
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
];
const WINE_KEYWORDS = [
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
];
const CIDER_KEYWORDS = ['cider', 'blanddryck'];
const NON_ALCOHOLIC_KEYWORDS = ['alkoholfritt'];

function matchesAnyKeyword_(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(^|[^a-zåäöé])${escaped}([^a-zåäöé]|$)`, 'i');
    return pattern.test(text);
  });
}

export function getBeverageEmoji_(product: SystembolagetProduct): string {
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

  if (matchesAnyKeyword_(categoryText, SPARKLING_KEYWORDS)) return '🍾';
  if (matchesAnyKeyword_(categoryText, BEER_KEYWORDS)) return '🍺';
  if (matchesAnyKeyword_(categoryText, SPIRITS_KEYWORDS)) return '🥃';
  if (matchesAnyKeyword_(categoryText, WINE_KEYWORDS)) return '🍷';
  if (matchesAnyKeyword_(categoryText, CIDER_KEYWORDS)) return '🍏';
  if (matchesAnyKeyword_(categoryText, NON_ALCOHOLIC_KEYWORDS)) return '🥤';

  return CONFIG.DEFAULT_RELEASE_EMOJI;
}

export function getEventTitle_(product: SystembolagetProduct, entity?: WatchedEntityConfig): string {
  const name = getProductName_(product);
  if (entity?.eventPrefix) {
    return `${entity.eventPrefix}${name}`;
  }

  const emoji = getBeverageEmoji_(product);
  return `${emoji} ${CONFIG.RELEASE_PREFIX}${name}`;
}

export function getCalendar_(): GoogleAppsScript.Calendar.Calendar {
  const calendars = CalendarApp.getCalendarsByName(CONFIG.CALENDAR_NAME);
  if (calendars.length > 0) return calendars[0];

  Logger.log(`Calendar "${CONFIG.CALENDAR_NAME}" does not exist. Creating it.`);
  return CalendarApp.createCalendar(CONFIG.CALENDAR_NAME);
}

export function createMarker_(productNumber: string, date: Date | null): string {
  return `[SB-CALENDAR:${productNumber}:${formatDate_(date)}]`;
}

export function eventExists_(
  calendar: GoogleAppsScript.Calendar.Calendar | null,
  date: Date,
  marker: string
): boolean {
  if (!calendar) return false;

  const start = new Date(date);
  start.setHours(0, 0, 0, 0);

  const end = new Date(date);
  end.setDate(end.getDate() + 1);
  end.setHours(0, 0, 0, 0);

  return calendar.getEvents(start, end).some((event) => (event.getDescription() || '').indexOf(marker) !== -1);
}

export function createCalendarEvent_(
  calendar: GoogleAppsScript.Calendar.Calendar | null,
  product: SystembolagetProduct,
  launchDate: Date,
  entity?: WatchedEntityConfig,
  dryRun = false
): void {
  const productNumber = getProductNumber_(product);
  const title = getEventTitle_(product, entity);

  const start = new Date(launchDate);
  start.setHours(CONFIG.RELEASE_START_HOUR, CONFIG.RELEASE_START_MINUTE, 0, 0);

  const end = new Date(launchDate);
  end.setHours(CONFIG.RELEASE_END_HOUR, CONFIG.RELEASE_END_MINUTE, 0, 0);

  if (dryRun) {
    Logger.log(`[DRY-RUN] WOULD CREATE EVENT: ${formatDate_(launchDate)} ${title} (${productNumber})`);
    return;
  }

  if (!calendar) {
    throw new Error('Calendar instance is missing for live event creation.');
  }

  calendar.createEvent(title, start, end, {
    location: CONFIG.LOCATION,
    description: buildDescription_(product, entity),
  });

  Logger.log(`CREATED: ${formatDate_(launchDate)} ${title} (${productNumber})`);
}

function buildDescription_(product: SystembolagetProduct, entity?: WatchedEntityConfig): string {
  const lines: string[] = [];

  const displayName = entity ? getEntityDisplayName_(entity) : '';
  const producerName = getProducerName_(product) || displayName;
  if (producerName) lines.push(producerName);

  const productNameThin = getProductNameThin_(product);
  if (productNameThin) lines.push(productNameThin);

  if (producerName || productNameThin) lines.push('');

  const category = getCategory_(product);
  if (category) lines.push(category, '');

  const price = getPrice_(product);
  if (price) lines.push(`${price} kr`);

  const productNumber = getProductNumber_(product);
  if (productNumber) lines.push(`No. ${productNumber}`);

  const packageText = getPackageText_(product);
  if (packageText) lines.push(packageText);

  const alcohol = getAlcohol_(product);
  if (alcohol) lines.push(`${alcohol} % vol.`);

  const standardGlasses = getStandardGlasses_(product);
  if (standardGlasses) lines.push(`${standardGlasses} standard glasses`);

  lines.push('');

  const taste = getTaste_(product);
  if (taste) lines.push(taste, '');

  const usage = getUsage_(product);
  if (usage) lines.push(usage, '');

  const url = getProductUrl_(product);
  if (url) lines.push(url);

  lines.push('', createMarker_(productNumber, getLaunchDate_(product)));

  return lines.join('\n');
}

export function getCategory_(product: SystembolagetProduct): string {
  return [product.categoryLevel1, product.categoryLevel2, product.categoryLevel3, product.categoryLevel4]
    .map((val) => (val ? String(val).trim() : ''))
    .filter(Boolean)
    .join(' > ');
}

function getPrice_(product: SystembolagetProduct): string {
  const rawValue = product.priceInclVat ?? product.PriceInclVat ?? product.price ?? product.Price;
  if (rawValue === null || rawValue === undefined) return '';

  const stringValue = String(rawValue).trim();
  if (!stringValue) return '';

  const num = Number(stringValue);
  if (!Number.isFinite(num)) return stringValue;

  return num.toFixed(2).replace('.', ',');
}

function getPackageText_(product: SystembolagetProduct): string {
  const packaging = product.bottleText || product.BottleText || product.packaging || product.Packaging || '';
  const volumeText = product.volumeText || product.VolumeText || '';
  const volume = product.volume || product.Volume || '';
  const volumePart = volumeText || (volume ? `${Number(volume)} ml` : '');

  if (packaging && volumePart) return `${packaging} ${volumePart}`;
  return packaging || volumePart || '';
}

function getAlcohol_(product: SystembolagetProduct): string {
  const rawValue = product.alcoholPercentage ?? product.AlcoholPercentage ?? product.alcohol ?? product.Alcohol ?? null;
  if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') return '';

  const num = Number(rawValue);
  if (!Number.isFinite(num)) return String(rawValue);

  return String(num).replace('.', ',');
}

function getStandardGlasses_(product: SystembolagetProduct): string {
  const rawValue =
    product.standardGlasses ?? product.StandardGlasses ?? product.standardGlass ?? product.StandardGlass ?? null;
  if (rawValue !== null && rawValue !== undefined && String(rawValue).trim() !== '') {
    const num = Number(rawValue);
    return Number.isFinite(num) ? num.toFixed(1).replace('.', ',') : String(rawValue);
  }

  const alcohol = Number(product.alcoholPercentage ?? product.AlcoholPercentage ?? 0);
  const volume = Number(product.volume ?? product.Volume ?? 0);
  if (!alcohol || !volume) return '';

  const totalGrams = volume * (alcohol / 100) * CONFIG.GRAMS_PER_ALCOHOL_PERCENT_AND_ML;
  const glasses = totalGrams / CONFIG.GRAMS_PER_STANDARD_GLASS;

  return glasses.toFixed(1).replace('.', ',');
}

function getTaste_(product: SystembolagetProduct): string {
  return product.taste || product.Taste || product.tasteDescription || product.TasteDescription || '';
}

function getUsage_(product: SystembolagetProduct): string {
  return product.usage || product.Usage || '';
}

function getUrlCategorySlug_(product: SystembolagetProduct): string {
  const level1 = String(product.categoryLevel1 || '').trim().toLowerCase();
  if (level1 === 'vin') return 'vin';
  if (level1 === 'sprit') return 'sprit';
  if (level1.includes('cider')) return 'cider-blanddrycker';
  if (level1.includes('alkoholfritt')) return 'alkoholfritt';
  return 'ol';
}

function getProductUrl_(product: SystembolagetProduct): string {
  const directUrl = product.productUrl || product.ProductUrl || product.url || product.Url || '';
  if (directUrl) return directUrl;

  const productNumber = getProductNumber_(product);
  if (!productNumber) return '';

  const categorySlug = getUrlCategorySlug_(product);
  return `https://www.systembolaget.se/produkt/${categorySlug}/${slugify_(getProductName_(product))}-${encodeURIComponent(productNumber)}/`;
}

function slugify_(text: string): string {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/å/g, 'a')
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}