import {
  extractProducts,
  fetchAllProducts,
  fetchProductPage,
  formatDate,
  getLaunchDate,
  getProducerName,
  getProductName,
  getProductNameThin,
  getProductNumber,
} from './api';
import {
  createEventMarker,
  getBeverageEmoji,
  getEventTitle,
  getProductCategory,
} from './calendar';
import {
  CONFIG,
  buildTestEntity,
  getEnabledImageImportEntities,
  getEnabledWatchedEntities,
  getEntityDisplayName,
  validateConfig,
} from './config';
import { runDailyImport, runFullImport, runImageImport } from './importRunner';
import { partitionEntityProducts, sortProductsByLaunchDate } from './productFilter';
import { resolveProductImageUrl } from './productImage';
import { ExcludedProductEntry, SystembolagetProduct } from './types';

const CLEAR_START_YEAR = 2015;
const CLEAR_END_OFFSET_YEARS = 1;
const FIRST_CALENDAR_INDEX = 0;
const FIRST_PRODUCT_INDEX = 0;
const SINGLE_PRODUCT_PAGE_SIZE = 1;
const INITIAL_MONTH_INDEX = 0;
const INITIAL_DAY_OF_MONTH = 1;

function logExcludedEntries(excludedEntries: ExcludedProductEntry[]): void {
  Logger.log('');
  Logger.log(`EXCLUDED PRODUCTS (${excludedEntries.length})`);
  Logger.log(CONFIG.logSubSeparator);

  if (!excludedEntries.length) {
    Logger.log('None');
    return;
  }

  for (const entry of excludedEntries) {
    const productNumber = getProductNumber(entry.product) || '(no number)';
    const productName = getProductName(entry.product);
    const producerName = getProducerName(entry.product) || '(none)';
    const categoryName = getProductCategory(entry.product) || '(none)';
    const launchDateLabel = formatDate(getLaunchDate(entry.product));
    Logger.log(
      `EXCLUDED: ${productNumber} | ${productName} | Producer: ${producerName} | Category: ${categoryName} | Launch: ${launchDateLabel} | Reason: ${entry.reason}`
    );
  }
}

function logImageCandidateFields(product: SystembolagetProduct): void {
  const matchingKeys = Object.keys(product)
    .filter((keyName) => /image|img|pic|photo|media|asset|url/i.test(keyName))
    .sort();

  Logger.log('IMAGE / MEDIA CANDIDATE FIELDS:');
  if (!matchingKeys.length) {
    Logger.log('No image/media candidate fields found on product object.');
    return;
  }

  for (const keyName of matchingKeys) {
    Logger.log(`${keyName} = ${JSON.stringify(product[keyName])}`);
  }
}

function clearCalendar(): void {
  const targetCalendarName = CONFIG.calendarName;
  const matchingCalendars = CalendarApp.getCalendarsByName(targetCalendarName);
  if (!matchingCalendars.length) {
    Logger.log(`No calendar found with name: ${targetCalendarName}`);
    return;
  }

  const targetCalendar = matchingCalendars[FIRST_CALENDAR_INDEX];
  const rangeStart = new Date(CLEAR_START_YEAR, INITIAL_MONTH_INDEX, INITIAL_DAY_OF_MONTH);
  const rangeEnd = new Date();
  rangeEnd.setFullYear(rangeEnd.getFullYear() + CLEAR_END_OFFSET_YEARS);

  const matchingEvents = targetCalendar.getEvents(rangeStart, rangeEnd);
  Logger.log(`Found ${matchingEvents.length} events to delete.`);
  for (const event of matchingEvents) {
    event.deleteEvent();
  }
  Logger.log('Calendar has been cleared.');
}

function importDaily(): void {
  runDailyImport(
    getEnabledWatchedEntities(),
    { isDryRun: false },
    '📅 Release Calendar: Daily Import Completed'
  );
}

function importFull(): void {
  runFullImport(
    getEnabledWatchedEntities(),
    { isDryRun: false },
    '📅 Release Calendar: Full Import Completed'
  );
}

function importProductImagesAll(): void {
  runImageImport(getEnabledImageImportEntities(), {
    shouldOverwrite: false,
    shouldSkipExisting: true,
  });
}

function importProductImagesAllOverwrite(): void {
  runImageImport(getEnabledImageImportEntities(), {
    shouldOverwrite: true,
    shouldSkipExisting: false,
  });
}

function inspectApi(): void {
  validateConfig({ requiresDropbox: false, requiresEmail: false });
  const response = fetchProductPage(1, CONFIG.testSearchQuery, {
    pageSize: SINGLE_PRODUCT_PAGE_SIZE,
  });
  const products = extractProducts(response);
  if (!products.length) {
    throw new Error(`No products found in API response:\n${JSON.stringify(response, null, 2)}`);
  }

  const firstProduct = products[FIRST_PRODUCT_INDEX];
  Logger.log(CONFIG.logSeparator);
  Logger.log('RETURNED FIELDS');
  Logger.log(CONFIG.logSeparator);

  const sortedKeys = Object.keys(firstProduct).sort();
  for (const keyName of sortedKeys) {
    Logger.log(`${keyName} = ${JSON.stringify(firstProduct[keyName])}`);
  }

  Logger.log(CONFIG.logSubSeparator);
  logImageCandidateFields(firstProduct);
  Logger.log(`Resolved image URL: ${resolveProductImageUrl(firstProduct) || '(none)'}`);
}

function testEntityFilter(): void {
  validateConfig({ requiresDropbox: false, requiresEmail: false });
  const testEntity = buildTestEntity(CONFIG.testSearchQuery);
  const displayName = getEntityDisplayName(testEntity);

  Logger.log(CONFIG.logSeparator);
  Logger.log(`TESTING ${displayName.toUpperCase()} FILTER`);
  Logger.log(CONFIG.logSeparator);

  const fetchedProducts = fetchAllProducts(testEntity.searchQuery);
  const { matched, excluded } = partitionEntityProducts(fetchedProducts, testEntity);

  Logger.log(`Total fetched: ${fetchedProducts.length}`);

  for (const product of matched) {
    Logger.log(
      `${getBeverageEmoji(product)} ${getProductNumber(product)} | ${getProductName(product)} | Category: ${getProductCategory(product)} | Producer: ${getProducerName(product)} | Launch: ${formatDate(getLaunchDate(product))}`
    );
  }

  logExcludedEntries(excluded);

  Logger.log('');
  Logger.log(`Number of ${displayName} matches: ${matched.length}`);
  Logger.log(`Number of excluded products: ${excluded.length}`);
}

function testImport(): void {
  validateConfig({ requiresDropbox: false, requiresEmail: false });
  const testEntity = buildTestEntity(CONFIG.testSearchQuery);
  const displayName = getEntityDisplayName(testEntity);

  Logger.log(CONFIG.logSeparator);
  Logger.log(`TEST IMPORT (${displayName})`);
  Logger.log(CONFIG.logSeparator);

  const fetchedProducts = fetchAllProducts(testEntity.searchQuery);
  const { matched: matchedProducts, excluded: excludedProducts } = partitionEntityProducts(
    fetchedProducts,
    testEntity
  );
  sortProductsByLaunchDate(matchedProducts);

  Logger.log(`Total fetched: ${fetchedProducts.length}`);
  Logger.log(`${displayName} products: ${matchedProducts.length}`);
  Logger.log(`Excluded products: ${excludedProducts.length}`);
  Logger.log('');
  Logger.log('PRODUCTS TO BE IMPORTED');
  Logger.log(CONFIG.logSeparator);

  for (const product of matchedProducts) {
    const launchDate = getLaunchDate(product);
    const productNumber = getProductNumber(product);

    Logger.log('');
    Logger.log(CONFIG.logSubSeparator);
    Logger.log(`Launch: ${formatDate(launchDate)}`);
    Logger.log(`Title: ${getEventTitle(product, testEntity)}`);
    Logger.log(`Producer: ${getProducerName(product) || displayName}`);
    Logger.log(`Product: ${getProductNameThin(product)}`);
    Logger.log(`Category: ${getProductCategory(product)}`);
    Logger.log(`Folder: ${testEntity.folderName}`);
    Logger.log(`Product Number: ${productNumber}`);
    Logger.log(`Image URL: ${resolveProductImageUrl(product) || '(none)'}`);
    Logger.log(`Marker: ${createEventMarker(productNumber, launchDate)}`);
  }

  logExcludedEntries(excludedProducts);

  Logger.log('');
  Logger.log(CONFIG.logSeparator);
  Logger.log('TEST IMPORT COMPLETED');
  Logger.log('No calendar events were created.');
  Logger.log(CONFIG.logSeparator);
}

function testImportDaily(): void {
  runDailyImport(getEnabledWatchedEntities(), { isDryRun: true });
}

function testImportEntityDaily(): void {
  const testEntity = buildTestEntity(CONFIG.testSearchQuery);
  runDailyImport([testEntity], { isDryRun: true });
}

function testImportEntityFull(): void {
  const testEntity = buildTestEntity(CONFIG.testSearchQuery);
  runFullImport([testEntity], { isDryRun: true });
}

function testImportFull(): void {
  runFullImport(getEnabledWatchedEntities(), { isDryRun: true });
}

(globalThis as Record<string, unknown>).clearCalendar = clearCalendar;
(globalThis as Record<string, unknown>).importDaily = importDaily;
(globalThis as Record<string, unknown>).importFull = importFull;
(globalThis as Record<string, unknown>).importProductImagesAll = importProductImagesAll;
(globalThis as Record<string, unknown>).importProductImagesAllOverwrite = importProductImagesAllOverwrite;
(globalThis as Record<string, unknown>).inspectApi = inspectApi;
(globalThis as Record<string, unknown>).testEntityFilter = testEntityFilter;
(globalThis as Record<string, unknown>).testImport = testImport;
(globalThis as Record<string, unknown>).testImportDaily = testImportDaily;
(globalThis as Record<string, unknown>).testImportEntityDaily = testImportEntityDaily;
(globalThis as Record<string, unknown>).testImportEntityFull = testImportEntityFull;
(globalThis as Record<string, unknown>).testImportFull = testImportFull;