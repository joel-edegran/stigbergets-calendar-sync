import {
  CONFIG,
  WatchedEntityConfig,
  validateConfig_,
  getNotificationEmail_,
  getWatchedEntities_,
  resolveWatchedEntity_,
} from './config';
import {
  fetchAllProducts_,
  extractProducts_,
  fetchProductPage_,
  isStigbergetProduct_,
  getLaunchDate_,
  getProductNumber_,
  getProductName_,
  getProducerName_,
  getProductNameThin_,
  getProductImageUrl_,
  getProductImageExtension_,
  formatDate_,
  SystembolagetProduct,
} from './api';
import { getCalendar_, createMarker_, eventExists_, createCalendarEvent_, getCategory_ } from './calendar';
import { buildProductImageFileName_, uploadImageToDropbox_ } from './dropbox';

const CLEAR_START_YEAR = 2015;
const CLEAR_END_OFFSET_YEARS = 1;

interface CreatedProductInfo {
  entityFolder: string;
  name: string;
  productNumber: string;
  launchDate: Date;
}

function importStigbergetsDaily(): void {
  validateConfig_();
  const calendar = getCalendar_();
  const entity = resolveWatchedEntity_(CONFIG.DEFAULT_ENTITY_ID);
  const minDate = getMinLookbackDate_();
  Logger.log(`API filter: launch date from ${formatDate_(minDate)} onwards.`);

  const createdProducts = runDailyImportForEntity_(calendar, entity, minDate);
  sendNotificationEmail_(
    `🍺 ${entity.folderName} Calendar: Daily Import Completed`,
    createdProducts,
    createdProducts.length,
    0
  );
}

function importStigbergetsAll(): void {
  validateConfig_();
  const calendar = getCalendar_();
  const entity = resolveWatchedEntity_(CONFIG.DEFAULT_ENTITY_ID);

  const createdProducts = runFullImportForEntity_(calendar, entity);
  sendNotificationEmail_(
    `🍺 ${entity.folderName} Calendar: Full Import Completed`,
    createdProducts,
    createdProducts.length,
    0
  );
}

function importAllWatchedEntitiesDaily(): void {
  validateConfig_();
  const calendar = getCalendar_();
  const minDate = getMinLookbackDate_();
  Logger.log(`API filter: launch date from ${formatDate_(minDate)} onwards.`);

  const allCreated: CreatedProductInfo[] = [];
  for (const entity of getWatchedEntities_()) {
    const createdForEntity = runDailyImportForEntity_(calendar, entity, minDate);
    allCreated.push(...createdForEntity);
  }

  sendNotificationEmail_(
    '🍺 Release Calendar: Daily Import Completed',
    allCreated,
    allCreated.length,
    0
  );
}

function importAllWatchedEntitiesFull(): void {
  validateConfig_();
  const calendar = getCalendar_();

  const allCreated: CreatedProductInfo[] = [];
  for (const entity of getWatchedEntities_()) {
    const createdForEntity = runFullImportForEntity_(calendar, entity);
    allCreated.push(...createdForEntity);
  }

  sendNotificationEmail_(
    '🍺 Release Calendar: Full Import Completed',
    allCreated,
    allCreated.length,
    0
  );
}

function inspectApi(): void {
  validateConfig_();
  const entity = resolveWatchedEntity_(CONFIG.DEFAULT_ENTITY_ID);
  const response = fetchProductPage_(1, { pageSize: 1 }, entity.searchQuery);
  const products = extractProductsArray_(response);
  if (!products.length) {
    throw new Error(`No products found in API response:\n${JSON.stringify(response, null, 2)}`);
  }

  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log('RETURNED FIELDS');
  Logger.log(CONFIG.LOG_SEPARATOR);

  const sortedKeys = Object.keys(products[0]).sort();
  for (const key of sortedKeys) {
    Logger.log(`${key} = ${JSON.stringify(products[0][key])}`);
  }

  Logger.log(CONFIG.LOG_SUB_SEPARATOR);
  logImageCandidateFields_(products[0]);
  Logger.log(`Resolved image URL: ${getProductImageUrl_(products[0]) || '(none)'}`);
}

function testStigbergetFilter(): void {
  validateConfig_();
  const entity = resolveWatchedEntity_(CONFIG.DEFAULT_ENTITY_ID);
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`TESTING ${entity.folderName.toUpperCase()} FILTER`);
  Logger.log(CONFIG.LOG_SEPARATOR);

  const products = fetchAllProducts_(entity.searchQuery);
  Logger.log(`Total fetched: ${products.length}`);

  let matches = 0;
  for (const product of products) {
    if (!matchesEntity_(product, entity)) continue;
    matches++;
    Logger.log(
      `${getProductNumber_(product)} | ${getProductName_(product)} | Producer: ${getProducerName_(product)} | Launch: ${formatDate_(getLaunchDate_(product))} | Image: ${getProductImageUrl_(product) || '(none)'}`
    );
  }

  Logger.log('');
  Logger.log(`Number of ${entity.folderName} matches: ${matches}`);
}

function testImport(): void {
  validateConfig_();
  const entity = resolveWatchedEntity_(CONFIG.DEFAULT_ENTITY_ID);
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`TEST IMPORT (${entity.folderName})`);
  Logger.log(CONFIG.LOG_SEPARATOR);

  const products = fetchAllProducts_(entity.searchQuery);
  const matchedProducts = products.filter((product) => matchesEntity_(product, entity));
  sortProductsByLaunchDate_(matchedProducts);

  Logger.log(`Total fetched: ${products.length}`);
  Logger.log(`${entity.folderName} products: ${matchedProducts.length}`);
  Logger.log('');
  Logger.log('PRODUCTS TO BE IMPORTED');
  Logger.log(CONFIG.LOG_SEPARATOR);

  for (const product of matchedProducts) {
    const launchDate = getLaunchDate_(product);
    const productNumber = getProductNumber_(product);

    Logger.log('');
    Logger.log(CONFIG.LOG_SUB_SEPARATOR);
    Logger.log(`Launch: ${formatDate_(launchDate)}`);
    Logger.log(`Title: ${CONFIG.EVENT_PREFIX}${getProductName_(product)}`);
    Logger.log(`Producer: ${getProducerName_(product)}`);
    Logger.log(`Product: ${getProductNameThin_(product)}`);
    Logger.log(`Category: ${getCategory_(product)}`);
    Logger.log(`Folder: ${entity.folderName}`);
    Logger.log(`Product Number: ${productNumber}`);
    Logger.log(`Image URL: ${getProductImageUrl_(product) || '(none)'}`);
    Logger.log(`Marker: ${createMarker_(productNumber, launchDate)}`);
  }

  Logger.log('');
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log('TEST IMPORT COMPLETED');
  Logger.log('No calendar events were created.');
  Logger.log(CONFIG.LOG_SEPARATOR);
}

function clearCalendar(): void {
  const targetCalendarName = CONFIG.CALENDAR_NAME;
  const calendars = CalendarApp.getCalendarsByName(targetCalendarName);
  if (!calendars.length) {
    Logger.log(`No calendar found with name: ${targetCalendarName}`);
    return;
  }

  const calendar = calendars[0];
  const startDate = new Date(CLEAR_START_YEAR, 0, 1);
  const endDate = new Date();
  endDate.setFullYear(endDate.getFullYear() + CLEAR_END_OFFSET_YEARS);

  const events = calendar.getEvents(startDate, endDate);
  Logger.log(`Found ${events.length} events to delete.`);

  for (const event of events) {
    event.deleteEvent();
  }
  Logger.log('Calendar has been cleared.');
}

const logImageCandidateFields_ = (product: Record<string, any>): void => {
  const matchingKeys = Object.keys(product)
    .filter((key) => /image|img|pic|photo|media|asset|url/i.test(key))
    .sort();

  Logger.log('IMAGE / MEDIA CANDIDATE FIELDS:');
  if (!matchingKeys.length) {
    Logger.log('No image/media candidate fields found on product object.');
    return;
  }

  for (const key of matchingKeys) {
    Logger.log(`${key} = ${JSON.stringify(product[key])}`);
  }
};

const matchesEntity_ = (product: SystembolagetProduct, entity: WatchedEntityConfig): boolean => {
  if (entity.searchQuery.toLowerCase() === CONFIG.SEARCH_QUERY.toLowerCase()) {
    return isStigbergetProduct_(product);
  }

  const queryLower = entity.searchQuery.toLowerCase();
  const producer = String(getProducerName_(product) || '').toLowerCase();
  const name = String(getProductName_(product) || '').toLowerCase();
  const thinName = String(getProductNameThin_(product) || '').toLowerCase();

  return producer.includes(queryLower) || name.includes(queryLower) || thinName.includes(queryLower);
};

const isOnOrAfterDate_ = (date: Date | null, minDate: Date): boolean => {
  if (!date || isNaN(date.getTime())) return false;
  return date.getTime() >= minDate.getTime();
};

const syncProductImage_ = (
  product: SystembolagetProduct,
  entity: WatchedEntityConfig,
  productNumber: string,
  productName: string,
  launchDate: Date | null
): void => {
  if (!CONFIG.ENABLE_DROPBOX_UPLOAD) return;

  const imageUrl = getProductImageUrl_(product);
  if (!imageUrl) {
    Logger.log(`MISSING IMAGE URL: ${productNumber} – ${productName}`);
    return;
  }

  const producerName = getProducerName_(product) || entity.folderName;
  const productNameThin = getProductNameThin_(product) || productName;
  const fileName = buildProductImageFileName_(
    launchDate,
    producerName,
    productNameThin,
    imageUrl,
    getProductImageExtension_(product)
  );

  try {
    uploadImageToDropbox_(imageUrl, fileName, entity.folderName, launchDate);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    Logger.log(`DROPBOX UPLOAD ERROR (${productNumber} – ${productName}): ${errorMessage}`);
  }
};

const runDailyImportForEntity_ = (
  calendar: GoogleAppsScript.Calendar.Calendar,
  entity: WatchedEntityConfig,
  minDate: Date
): CreatedProductInfo[] => {
  const minDateString = formatDate_(minDate);
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`${entity.folderName.toUpperCase()} – DAILY IMPORT`);
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`Search query: "${entity.searchQuery}" | Folder: ${entity.folderName}`);

  const allProducts = fetchAllProducts_(entity.searchQuery);
  const recentEntityProducts = allProducts.filter(
    (product) => matchesEntity_(product, entity) && isOnOrAfterDate_(getLaunchDate_(product), minDate)
  );
  Logger.log(`${entity.folderName} products: ${recentEntityProducts.length}`);

  sortProductsByLaunchDate_(recentEntityProducts);

  let created = 0;
  let existing = 0;
  let missingNumber = 0;
  const createdProducts: CreatedProductInfo[] = [];

  for (const product of recentEntityProducts) {
    const launchDate = getLaunchDate_(product);
    if (!launchDate) continue;

    const productNumber = getProductNumber_(product);
    if (!productNumber) {
      Logger.log(`MISSING PRODUCT NUMBER: ${getProductName_(product)}`);
      missingNumber++;
      continue;
    }

    const marker = createMarker_(productNumber, launchDate);
    if (CONFIG.SKIP_EXISTING_EVENTS && eventExists_(calendar, launchDate, marker)) {
      Logger.log(`ALREADY EXISTS: ${productNumber} – ${getProductName_(product)}`);
      existing++;
      continue;
    }

    const productName = getProductName_(product);
    createCalendarEvent_(calendar, product, launchDate);
    syncProductImage_(product, entity, productNumber, productName, launchDate);
    created++;
    createdProducts.push({
      entityFolder: entity.folderName,
      name: productName,
      productNumber,
      launchDate,
    });
  }

  logDailySummary_(
    entity.folderName,
    minDateString,
    allProducts.length,
    recentEntityProducts.length,
    created,
    existing,
    missingNumber
  );

  return createdProducts;
};

const runFullImportForEntity_ = (
  calendar: GoogleAppsScript.Calendar.Calendar,
  entity: WatchedEntityConfig
): CreatedProductInfo[] => {
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`${entity.folderName.toUpperCase()} – FULL IMPORT`);
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`Search query: "${entity.searchQuery}" | Folder: ${entity.folderName}`);
  Logger.log('Fetching products from Systembolaget...');

  const products = fetchAllProducts_(entity.searchQuery);
  Logger.log(`Products after pagination: ${products.length}`);

  const matchedProducts = products.filter((product) => matchesEntity_(product, entity));
  Logger.log(`Products after ${entity.folderName} filter: ${matchedProducts.length}`);

  sortProductsByLaunchDate_(matchedProducts);

  let created = 0;
  let existing = 0;
  let missingDate = 0;
  let missingNumber = 0;
  const createdProducts: CreatedProductInfo[] = [];

  for (const product of matchedProducts) {
    const launchDate = getLaunchDate_(product);
    if (!launchDate) {
      Logger.log(`MISSING RELEASE DATE: ${getProductName_(product)}`);
      missingDate++;
      continue;
    }

    const productNumber = getProductNumber_(product);
    if (!productNumber) {
      Logger.log(`MISSING PRODUCT NUMBER: ${getProductName_(product)}`);
      missingNumber++;
      continue;
    }

    const marker = createMarker_(productNumber, launchDate);
    if (CONFIG.SKIP_EXISTING_EVENTS && eventExists_(calendar, launchDate, marker)) {
      Logger.log(`ALREADY EXISTS: ${productNumber} – ${getProductName_(product)}`);
      existing++;
      continue;
    }

    const productName = getProductName_(product);
    createCalendarEvent_(calendar, product, launchDate);
    syncProductImage_(product, entity, productNumber, productName, launchDate);
    created++;
    createdProducts.push({
      entityFolder: entity.folderName,
      name: productName,
      productNumber,
      launchDate,
    });
  }

  logSummary_(
    `${entity.folderName.toUpperCase()} – FULL IMPORT COMPLETED`,
    products.length,
    matchedProducts.length,
    created,
    existing,
    missingDate,
    missingNumber
  );

  return createdProducts;
};

const sortProductsByLaunchDate_ = (products: any[]): void => {
  products.sort((a, b) => {
    const dateA = getLaunchDate_(a);
    const dateB = getLaunchDate_(b);
    if (!dateA && !dateB) return 0;
    if (!dateA) return 1;
    if (!dateB) return -1;
    return dateA.getTime() - dateB.getTime();
  });
};

const getMinLookbackDate_ = (): Date => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const minDate = new Date(today);
  minDate.setDate(minDate.getDate() - CONFIG.DAILY_LOOKBACK_DAYS);
  return minDate;
};

const extractProductsArray_ = (data: any): any[] => {
  if (Array.isArray(data)) return data;
  return (
    data?.products ||
    data?.ProductSearchResults ||
    data?.data?.products ||
    data?.data?.ProductSearchResults ||
    []
  );
};

const sendNotificationEmail_ = (
  subject: string,
  createdProducts: CreatedProductInfo[],
  createdCount: number,
  existingCount: number
): void => {
  if (!CONFIG.ENABLE_EMAIL_NOTIFICATIONS) return;
  if (createdCount === 0) return;

  const recipientEmail = getNotificationEmail_();
  if (!recipientEmail) return;

  const lines: string[] = [
    'Summary of release calendar sync:',
    `• New events created: ${createdCount}`,
    `• Existing events skipped: ${existingCount}`,
    '',
    'Added products:',
  ];

  for (const item of createdProducts) {
    lines.push(
      `• [${formatDate_(item.launchDate)}] (${item.entityFolder}) ${item.name} (No. ${item.productNumber})`
    );
  }

  MailApp.sendEmail({
    to: recipientEmail,
    subject: subject,
    body: lines.join('\n'),
  });

  Logger.log(`Notification email sent to ${recipientEmail}`);
};

const logSummary_ = (
  title: string,
  totalFetched: number,
  filtered: number,
  created: number,
  existing: number,
  missingDate: number,
  missingNumber: number
): void => {
  Logger.log('');
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(title);
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`Products fetched: ${totalFetched}`);
  Logger.log(`Matched products: ${filtered}`);
  Logger.log(`Created events: ${created}`);
  Logger.log(`Already existing: ${existing}`);
  Logger.log(`Without release date: ${missingDate}`);
  Logger.log(`Without product number: ${missingNumber}`);
  Logger.log(CONFIG.LOG_SEPARATOR);
};

const logDailySummary_ = (
  label: string,
  minDateString: string,
  totalFetched: number,
  filtered: number,
  created: number,
  existing: number,
  missingNumber: number
): void => {
  Logger.log('');
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`${label.toUpperCase()} – DAILY IMPORT COMPLETED`);
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`API date filter: from ${minDateString}`);
  Logger.log(`Products fetched from API: ${totalFetched}`);
  Logger.log(`Matched products: ${filtered}`);
  Logger.log(`Created events: ${created}`);
  Logger.log(`Already existing: ${existing}`);
  Logger.log(`Without product number: ${missingNumber}`);
  Logger.log(CONFIG.LOG_SEPARATOR);
};

(globalThis as any).importStigbergetsDaily = importStigbergetsDaily;
(globalThis as any).importStigbergetsAll = importStigbergetsAll;
(globalThis as any).importAllWatchedEntitiesDaily = importAllWatchedEntitiesDaily;
(globalThis as any).importAllWatchedEntitiesFull = importAllWatchedEntitiesFull;
(globalThis as any).inspectApi = inspectApi;
(globalThis as any).testStigbergetFilter = testStigbergetFilter;
(globalThis as any).testImport = testImport;
(globalThis as any).clearCalendar = clearCalendar;