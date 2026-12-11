import {
  CONFIG,
  WatchedEntityConfig,
  buildTestEntity_,
  getEntityDisplayName_,
  getImageImportEntities_,
  getNotificationEmail_,
  getWatchedEntities_,
  isEntityEnabled_,
  shouldSaveImage_,
  shouldSyncCalendar_,
  validateConfig_,
} from './config';
import {
  SystembolagetProduct,
  fetchAllProducts_,
  fetchProductPage_,
  formatDate_,
  getLaunchDate_,
  getProducerName_,
  getProductImageExtension_,
  getProductImageUrl_,
  getProductNameThin_,
  getProductName_,
  getProductNumber_,
  matchesSearchQueryProduct_,
} from './api';
import {
  createCalendarEvent_,
  createMarker_,
  eventExists_,
  getBeverageEmoji_,
  getCalendar_,
  getCategory_,
  getEventTitle_,
} from './calendar';
import { DropboxUploadOptions, buildProductImageFileName_, uploadImageToDropbox_ } from './dropbox';

const CLEAR_START_YEAR = 2015;
const CLEAR_END_OFFSET_YEARS = 1;

interface ImportOptions {
  dryRun: boolean;
}

interface CreatedProductSummary {
  entityLabel: string;
  entityFolder: string;
  emoji: string;
  name: string;
  productNumber: string;
  launchDate: Date;
}

interface EntityImportResult {
  createdProducts: CreatedProductSummary[];
  existingCount: number;
}

interface ExcludedProductEntry {
  product: SystembolagetProduct;
  reason: string;
}

interface PartitionedEntityProducts {
  matched: SystembolagetProduct[];
  excluded: ExcludedProductEntry[];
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

function importDaily(): void {
  runDailyForEntities_(getWatchedEntities_(), { dryRun: false }, '📅 Release Calendar: Daily Import Completed');
}

function importFull(): void {
  runFullForEntities_(getWatchedEntities_(), { dryRun: false }, '📅 Release Calendar: Full Import Completed');
}

function importProductImagesAll(): void {
  runImageImportForEntities_(getImageImportEntities_(), { overwrite: false, skipExisting: true });
}

function importProductImagesAllOverwrite(): void {
  runImageImportForEntities_(getImageImportEntities_(), { overwrite: true, skipExisting: false });
}

function inspectApi(): void {
  validateConfig_({ requireDropbox: false, requireEmail: false });
  const response = fetchProductPage_(1, { pageSize: 1 }, CONFIG.TEST_SEARCH_QUERY);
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

function testEntityFilter(): void {
  validateConfig_({ requireDropbox: false, requireEmail: false });
  const entity = buildTestEntity_(CONFIG.TEST_SEARCH_QUERY);
  const displayName = getEntityDisplayName_(entity);

  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`TESTING ${displayName.toUpperCase()} FILTER`);
  Logger.log(CONFIG.LOG_SEPARATOR);

  const products = fetchAllProducts_(entity.searchQuery);
  const { matched, excluded } = partitionEntityProducts_(products, entity);

  Logger.log(`Total fetched: ${products.length}`);

  for (const product of matched) {
    Logger.log(
      `${getBeverageEmoji_(product)} ${getProductNumber_(product)} | ${getProductName_(product)} | Category: ${getCategory_(product)} | Producer: ${getProducerName_(product)} | Launch: ${formatDate_(getLaunchDate_(product))}`
    );
  }

  logExcludedProducts_(excluded);

  Logger.log('');
  Logger.log(`Number of ${displayName} matches: ${matched.length}`);
  Logger.log(`Number of excluded products: ${excluded.length}`);
}

function testImport(): void {
  validateConfig_({ requireDropbox: false, requireEmail: false });
  const entity = buildTestEntity_(CONFIG.TEST_SEARCH_QUERY);
  const displayName = getEntityDisplayName_(entity);

  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`TEST IMPORT (${displayName})`);
  Logger.log(CONFIG.LOG_SEPARATOR);

  const products = fetchAllProducts_(entity.searchQuery);
  const { matched: matchedProducts, excluded: excludedProducts } = partitionEntityProducts_(products, entity);
  sortProductsByLaunchDate_(matchedProducts);

  Logger.log(`Total fetched: ${products.length}`);
  Logger.log(`${displayName} products: ${matchedProducts.length}`);
  Logger.log(`Excluded products: ${excludedProducts.length}`);
  Logger.log('');
  Logger.log('PRODUCTS TO BE IMPORTED');
  Logger.log(CONFIG.LOG_SEPARATOR);

  for (const product of matchedProducts) {
    const launchDate = getLaunchDate_(product);
    const productNumber = getProductNumber_(product);

    Logger.log('');
    Logger.log(CONFIG.LOG_SUB_SEPARATOR);
    Logger.log(`Launch: ${formatDate_(launchDate)}`);
    Logger.log(`Title: ${getEventTitle_(product, entity)}`);
    Logger.log(`Producer: ${getProducerName_(product) || displayName}`);
    Logger.log(`Product: ${getProductNameThin_(product)}`);
    Logger.log(`Category: ${getCategory_(product)}`);
    Logger.log(`Folder: ${entity.folderName}`);
    Logger.log(`Product Number: ${productNumber}`);
    Logger.log(`Image URL: ${getProductImageUrl_(product) || '(none)'}`);
    Logger.log(`Marker: ${createMarker_(productNumber, launchDate)}`);
  }

  logExcludedProducts_(excludedProducts);

  Logger.log('');
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log('TEST IMPORT COMPLETED');
  Logger.log('No calendar events were created.');
  Logger.log(CONFIG.LOG_SEPARATOR);
}

function testImportDaily(): void {
  runDailyForEntities_(getWatchedEntities_(), { dryRun: true });
}

function testImportEntityDaily(): void {
  const testEntity = buildTestEntity_(CONFIG.TEST_SEARCH_QUERY);
  runDailyForEntities_([testEntity], { dryRun: true });
}

function testImportEntityFull(): void {
  const testEntity = buildTestEntity_(CONFIG.TEST_SEARCH_QUERY);
  runFullForEntities_([testEntity], { dryRun: true });
}

function testImportFull(): void {
  runFullForEntities_(getWatchedEntities_(), { dryRun: true });
}

const requiresDropboxForWatchedEntities_ = (entities: WatchedEntityConfig[], dryRun: boolean): boolean => {
  if (dryRun) return false;
  if (!CONFIG.ENABLE_DROPBOX_UPLOAD) return false;
  return entities.some(shouldSaveImage_);
};

const runImageImportForEntities_ = (
  entities: WatchedEntityConfig[],
  uploadOptions: DropboxUploadOptions
): void => {
  const activeEntities = entities.filter(isEntityEnabled_);

  validateConfig_({
    requireDropbox: CONFIG.ENABLE_DROPBOX_UPLOAD && activeEntities.length > 0,
    requireEmail: false,
  });

  if (!CONFIG.ENABLE_DROPBOX_UPLOAD) {
    Logger.log('Dropbox upload is disabled in CONFIG.ENABLE_DROPBOX_UPLOAD.');
    return;
  }

  if (!activeEntities.length) {
    Logger.log('No enabled entities in IMAGE_IMPORT_ENTITIES.');
    return;
  }

  for (const entity of activeEntities) {
    const displayName = getEntityDisplayName_(entity);
    Logger.log(CONFIG.LOG_SEPARATOR);
    Logger.log(`${displayName.toUpperCase()} – IMAGE IMPORT (overwrite: ${Boolean(uploadOptions.overwrite)})`);
    Logger.log(CONFIG.LOG_SEPARATOR);
    Logger.log(`Search query: "${entity.searchQuery}" | Folder: ${entity.folderName}`);

    const products = fetchAllProducts_(entity.searchQuery);
    const matchedProducts = products.filter((product) => matchesEntity_(product, entity));
    sortProductsByLaunchDate_(matchedProducts);

    Logger.log(`Matched products: ${matchedProducts.length}`);

    for (const product of matchedProducts) {
      const productNumber = getProductNumber_(product);
      if (!productNumber) {
        Logger.log(`MISSING PRODUCT NUMBER: ${getProductName_(product)}`);
        continue;
      }

      const productName = getProductName_(product);
      const launchDate = getLaunchDate_(product);
      syncProductImage_(product, entity, productNumber, productName, launchDate, {
        dryRun: false,
        uploadOptions,
        requireSaveImageFlag: false,
      });
    }
  }
};

const runDailyForEntities_ = (
  entities: WatchedEntityConfig[],
  options: ImportOptions,
  emailSubject?: string
): void => {
  validateConfig_({
    requireDropbox: requiresDropboxForWatchedEntities_(entities, options.dryRun),
    requireEmail: !options.dryRun && CONFIG.ENABLE_EMAIL_NOTIFICATIONS,
  });

  if (!entities.length) {
    Logger.log('No enabled entities to run for daily import.');
    return;
  }

  const hasCalendarEntities = entities.some(shouldSyncCalendar_);
  const calendar = !options.dryRun && hasCalendarEntities ? getCalendar_() : null;
  const minDate = getMinLookbackDate_();

  Logger.log(`API filter: launch date from ${formatDate_(minDate)} onwards. Dry-run: ${options.dryRun}`);
  const allCreated: CreatedProductSummary[] = [];
  let totalExisting = 0;

  for (const entity of entities) {
    const result = runDailyImportForEntity_(calendar, entity, minDate, options);
    allCreated.push(...result.createdProducts);
    totalExisting += result.existingCount;
  }

  if (!options.dryRun && emailSubject) {
    sendNotificationEmail_(emailSubject, allCreated, allCreated.length, totalExisting);
  }
};

const runFullForEntities_ = (
  entities: WatchedEntityConfig[],
  options: ImportOptions,
  emailSubject?: string
): void => {
  validateConfig_({
    requireDropbox: requiresDropboxForWatchedEntities_(entities, options.dryRun),
    requireEmail: !options.dryRun && CONFIG.ENABLE_EMAIL_NOTIFICATIONS,
  });

  if (!entities.length) {
    Logger.log('No enabled entities to run for full import.');
    return;
  }

  const hasCalendarEntities = entities.some(shouldSyncCalendar_);
  const calendar = !options.dryRun && hasCalendarEntities ? getCalendar_() : null;
  Logger.log(`Dry-run: ${options.dryRun}`);

  const allCreated: CreatedProductSummary[] = [];
  let totalExisting = 0;

  for (const entity of entities) {
    const result = runFullImportForEntity_(calendar, entity, options);
    allCreated.push(...result.createdProducts);
    totalExisting += result.existingCount;
  }

  if (!options.dryRun && emailSubject) {
    sendNotificationEmail_(emailSubject, allCreated, allCreated.length, totalExisting);
  }
};

const partitionEntityProducts_ = (
  products: SystembolagetProduct[],
  entity: WatchedEntityConfig
): PartitionedEntityProducts => {
  const matched: SystembolagetProduct[] = [];
  const excluded: ExcludedProductEntry[] = [];

  for (const product of products) {
    if (!matchesEntity_(product, entity)) {
      excluded.push({ product, reason: 'No match for entity filter' });
      continue;
    }

    if (!getLaunchDate_(product)) {
      excluded.push({ product, reason: 'Missing launch date' });
      continue;
    }

    matched.push(product);
  }

  return { matched, excluded };
};

const logExcludedProducts_ = (excluded: ExcludedProductEntry[]): void => {
  Logger.log('');
  Logger.log(`EXCLUDED PRODUCTS (${excluded.length})`);
  Logger.log(CONFIG.LOG_SUB_SEPARATOR);

  if (!excluded.length) {
    Logger.log('None');
    return;
  }

  for (const entry of excluded) {
    const { product, reason } = entry;
    Logger.log(
      `EXCLUDED: ${getProductNumber_(product) || '(no number)'} | ${getProductName_(product)} | Producer: ${getProducerName_(product) || '(none)'} | Category: ${getCategory_(product) || '(none)'} | Launch: ${formatDate_(getLaunchDate_(product))} | Reason: ${reason}`
    );
  }
};

const logImageCandidateFields_ = (product: SystembolagetProduct): void => {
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
  if (matchesSearchQueryProduct_(product, entity.searchQuery)) return true;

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

interface SyncProductImageOptions {
  dryRun: boolean;
  uploadOptions?: DropboxUploadOptions;
  requireSaveImageFlag?: boolean;
}

const syncProductImage_ = (
  product: SystembolagetProduct,
  entity: WatchedEntityConfig,
  productNumber: string,
  productName: string,
  launchDate: Date | null,
  options: SyncProductImageOptions
): void => {
  if (!CONFIG.ENABLE_DROPBOX_UPLOAD) return;

  const requireSaveImageFlag = options.requireSaveImageFlag ?? true;
  if (requireSaveImageFlag && !shouldSaveImage_(entity)) return;
  if (!requireSaveImageFlag && !isEntityEnabled_(entity)) return;

  const imageUrl = getProductImageUrl_(product);
  if (!imageUrl) {
    Logger.log(`MISSING IMAGE URL: ${productNumber} – ${productName}`);
    return;
  }

  const displayName = getEntityDisplayName_(entity);
  const fileName = buildProductImageFileName_(
    launchDate,
    getProducerName_(product) || displayName,
    getProductNameThin_(product) || productName,
    imageUrl,
    getProductImageExtension_(product)
  );

  if (options.dryRun) {
    Logger.log(`[DRY-RUN] WOULD UPLOAD IMAGE: ${entity.folderName}/${fileName} (${imageUrl})`);
    return;
  }

  try {
    uploadImageToDropbox_(imageUrl, fileName, entity.folderName, launchDate, options.uploadOptions);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    Logger.log(`DROPBOX UPLOAD ERROR (${productNumber} – ${productName}): ${errorMessage}`);
  }
};

const processEntityProduct_ = (
  calendar: GoogleAppsScript.Calendar.Calendar | null,
  entity: WatchedEntityConfig,
  product: SystembolagetProduct,
  launchDate: Date,
  options: ImportOptions,
  counters: { created: number; existing: number },
  createdProducts: CreatedProductSummary[]
): void => {
  const displayName = getEntityDisplayName_(entity);
  const productNumber = getProductNumber_(product);
  const productName = getProductName_(product);
  const syncCalendar = shouldSyncCalendar_(entity);
  const saveImage = shouldSaveImage_(entity);

  if (!syncCalendar && !saveImage) {
    return;
  }

  if (syncCalendar) {
    const marker = createMarker_(productNumber, launchDate);
    if (CONFIG.SKIP_EXISTING_EVENTS && eventExists_(calendar, launchDate, marker)) {
      Logger.log(`ALREADY EXISTS: ${productNumber} – ${productName}`);
      counters.existing++;
      return;
    }

    createCalendarEvent_(calendar, product, launchDate, entity, options.dryRun);
    counters.created++;
    createdProducts.push({
      entityLabel: displayName,
      entityFolder: entity.folderName,
      emoji: getBeverageEmoji_(product),
      name: productName,
      productNumber,
      launchDate,
    });
  }

  if (saveImage) {
    syncProductImage_(product, entity, productNumber, productName, launchDate, {
      dryRun: options.dryRun,
      requireSaveImageFlag: true,
    });
  }
};

const runDailyImportForEntity_ = (
  calendar: GoogleAppsScript.Calendar.Calendar | null,
  entity: WatchedEntityConfig,
  minDate: Date,
  options: ImportOptions
): EntityImportResult => {
  const displayName = getEntityDisplayName_(entity);
  const minDateString = formatDate_(minDate);

  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`${displayName.toUpperCase()} – DAILY IMPORT`);
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(
    `Search query: "${entity.searchQuery}" | Folder: ${entity.folderName} | Calendar: ${shouldSyncCalendar_(entity)} | SaveImage: ${shouldSaveImage_(entity)} | Dry-run: ${options.dryRun}`
  );

  const allProducts = fetchAllProducts_(entity.searchQuery);
  const recentEntityProducts = allProducts.filter(
    (product) => matchesEntity_(product, entity) && isOnOrAfterDate_(getLaunchDate_(product), minDate)
  );

  Logger.log(`${displayName} products: ${recentEntityProducts.length}`);
  sortProductsByLaunchDate_(recentEntityProducts);

  const counters = { created: 0, existing: 0 };
  let missingNumber = 0;
  const createdProducts: CreatedProductSummary[] = [];

  for (const product of recentEntityProducts) {
    const launchDate = getLaunchDate_(product);
    if (!launchDate) continue;

    const productNumber = getProductNumber_(product);
    if (!productNumber) {
      Logger.log(`MISSING PRODUCT NUMBER: ${getProductName_(product)}`);
      missingNumber++;
      continue;
    }

    processEntityProduct_(calendar, entity, product, launchDate, options, counters, createdProducts);
  }

  logDailySummary_(
    displayName,
    minDateString,
    allProducts.length,
    recentEntityProducts.length,
    counters.created,
    counters.existing,
    missingNumber
  );

  return {
    createdProducts,
    existingCount: counters.existing,
  };
};

const runFullImportForEntity_ = (
  calendar: GoogleAppsScript.Calendar.Calendar | null,
  entity: WatchedEntityConfig,
  options: ImportOptions
): EntityImportResult => {
  const displayName = getEntityDisplayName_(entity);

  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(`${displayName.toUpperCase()} – FULL IMPORT`);
  Logger.log(CONFIG.LOG_SEPARATOR);
  Logger.log(
    `Search query: "${entity.searchQuery}" | Folder: ${entity.folderName} | Calendar: ${shouldSyncCalendar_(entity)} | SaveImage: ${shouldSaveImage_(entity)} | Dry-run: ${options.dryRun}`
  );
  Logger.log('Fetching products from Systembolaget...');

  const products = fetchAllProducts_(entity.searchQuery);
  Logger.log(`Products after pagination: ${products.length}`);

  const matchedProducts = products.filter((product) => matchesEntity_(product, entity));
  Logger.log(`Products after ${displayName} filter: ${matchedProducts.length}`);

  sortProductsByLaunchDate_(matchedProducts);

  const counters = { created: 0, existing: 0 };
  let missingDate = 0;
  let missingNumber = 0;
  const createdProducts: CreatedProductSummary[] = [];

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

    processEntityProduct_(calendar, entity, product, launchDate, options, counters, createdProducts);
  }

  logSummary_(
    `${displayName.toUpperCase()} – FULL IMPORT COMPLETED`,
    products.length,
    matchedProducts.length,
    counters.created,
    counters.existing,
    missingDate,
    missingNumber
  );

  return {
    createdProducts,
    existingCount: counters.existing,
  };
};

const sortProductsByLaunchDate_ = (products: SystembolagetProduct[]): void => {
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

const extractProductsArray_ = (data: any): SystembolagetProduct[] => {
  if (Array.isArray(data)) return data;
  return (
    data?.products || data?.ProductSearchResults || data?.data?.products || data?.data?.ProductSearchResults || []
  );
};

const sendNotificationEmail_ = (
  subject: string,
  createdProducts: CreatedProductSummary[],
  createdCount: number,
  existingCount: number
): void => {
  if (!CONFIG.ENABLE_EMAIL_NOTIFICATIONS) return;
  if (createdCount === 0) return;

  const recipientEmail = getNotificationEmail_();
  if (!recipientEmail) return;

  const lines = [
    'Summary of release calendar sync:',
    `• New events created: ${createdCount}`,
    `• Existing events skipped: ${existingCount}`,
    '',
    'Added products:',
  ];

  for (const item of createdProducts) {
    lines.push(
      `${item.emoji} [${formatDate_(item.launchDate)}] (${item.entityLabel}) ${item.name} (No. ${item.productNumber})`
    );
  }

  MailApp.sendEmail({
    to: recipientEmail,
    subject,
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

(globalThis as any).clearCalendar = clearCalendar;
(globalThis as any).importDaily = importDaily;
(globalThis as any).importFull = importFull;
(globalThis as any).importProductImagesAll = importProductImagesAll;
(globalThis as any).importProductImagesAllOverwrite = importProductImagesAllOverwrite;
(globalThis as any).inspectApi = inspectApi;
(globalThis as any).testEntityFilter = testEntityFilter;
(globalThis as any).testImport = testImport;
(globalThis as any).testImportDaily = testImportDaily;
(globalThis as any).testImportEntityDaily = testImportEntityDaily;
(globalThis as any).testImportEntityFull = testImportEntityFull;
(globalThis as any).testImportFull = testImportFull;