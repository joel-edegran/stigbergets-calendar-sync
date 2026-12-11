import {
  fetchAllProducts,
  formatDate,
  getLaunchDate,
  getProductName,
  getProductNameThin,
  getProducerName,
  getProductNumber,
} from './api';
import {
  createCalendarEvent,
  createEventMarker,
  doesEventExist,
  getBeverageEmoji,
  getOrCreateCalendar,
} from './calendar';
import {
  CONFIG,
  canSaveImage,
  canSyncCalendar,
  getEntityDisplayName,
  isEntityEnabled,
  validateConfig,
} from './config';
import { uploadImageToDropbox } from './dropbox';
import { sendNotificationEmail } from './notifications';
import { isOnOrAfterDate, matchesEntity, sortProductsByLaunchDate } from './productFilter';
import {
  buildProductImageFileName,
  resolveProductImageExtension,
  resolveProductImageUrl,
} from './productImage';
import {
  CreatedProductSummary,
  EntityImportOutcome,
  ImageImportEntityConfig,
  ImageUploadOptions,
  ImportRunOptions,
  SystembolagetProduct,
  WatchedEntityConfig,
} from './types';

const ZERO_COUNT = 0;

type ProductSelector = (
  allProducts: SystembolagetProduct[],
  entity: WatchedEntityConfig
) => SystembolagetProduct[];

interface ProductCounters {
  createdCount: number;
  existingCount: number;
  missingDateCount: number;
  missingNumberCount: number;
}

interface ImageSyncRequest {
  product: SystembolagetProduct;
  entity: ImageImportEntityConfig;
  productNumber: string;
  productName: string;
  launchDate: Date | null;
  isDryRun: boolean;
  requiresSaveImageFlag: boolean;
  uploadOptions?: ImageUploadOptions;
}

function requiresDropboxForWatchedEntities(
  entities: WatchedEntityConfig[],
  isDryRun: boolean
): boolean {
  if (isDryRun || !CONFIG.isDropboxUploadEnabled) {
    return false;
  }
  return entities.some(canSaveImage);
}

function getMinimumLookbackDate(): Date {
  const todayStart = new Date();
  todayStart.setHours(ZERO_COUNT, ZERO_COUNT, ZERO_COUNT, ZERO_COUNT);

  const minimumDate = new Date(todayStart);
  minimumDate.setDate(minimumDate.getDate() - CONFIG.dailyLookbackDays);
  return minimumDate;
}

function syncProductImage(request: ImageSyncRequest): void {
  if (!CONFIG.isDropboxUploadEnabled) {
    return;
  }

  const watchedEntity = request.entity as WatchedEntityConfig;
  const isAllowedByFlag = request.requiresSaveImageFlag
    ? canSaveImage(watchedEntity)
    : isEntityEnabled(request.entity);
  if (!isAllowedByFlag) {
    return;
  }

  const imageUrl = resolveProductImageUrl(request.product);
  if (!imageUrl) {
    Logger.log(`MISSING IMAGE URL: ${request.productNumber} - ${request.productName}`);
    return;
  }

  const displayName = getEntityDisplayName(request.entity);
  const fileName = buildProductImageFileName(
    request.launchDate,
    getProducerName(request.product) || displayName,
    getProductNameThin(request.product) || request.productName,
    imageUrl,
    resolveProductImageExtension(request.product)
  );

  if (request.isDryRun) {
    Logger.log(
      `[DRY-RUN] WOULD UPLOAD IMAGE: ${request.entity.folderName}/${fileName} (${imageUrl})`
    );
    return;
  }

  try {
    uploadImageToDropbox({
      imageUrl,
      fileName,
      category: request.entity.folderName,
      launchDate: request.launchDate,
      options: request.uploadOptions,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    Logger.log(
      `DROPBOX UPLOAD ERROR (${request.productNumber} - ${request.productName}): ${errorMessage}`
    );
  }
}

interface ProcessProductRequest {
  calendar: GoogleAppsScript.Calendar.Calendar | null;
  entity: WatchedEntityConfig;
  product: SystembolagetProduct;
  launchDate: Date;
  options: ImportRunOptions;
  counters: ProductCounters;
  createdProducts: CreatedProductSummary[];
}

function processWatchedProduct(request: ProcessProductRequest): void {
  const shouldSyncCalendar = canSyncCalendar(request.entity);
  const shouldSaveImage = canSaveImage(request.entity);

  if (!shouldSyncCalendar && !shouldSaveImage) {
    return;
  }

  const displayName = getEntityDisplayName(request.entity);
  const productNumber = getProductNumber(request.product);
  const productName = getProductName(request.product);

  if (shouldSyncCalendar) {
    const eventMarker = createEventMarker(productNumber, request.launchDate);
    if (
      CONFIG.shouldSkipExistingEvents &&
      doesEventExist(request.calendar, request.launchDate, eventMarker)
    ) {
      Logger.log(`ALREADY EXISTS: ${productNumber} - ${productName}`);
      request.counters.existingCount++;
      return;
    }

    createCalendarEvent({
      calendar: request.calendar,
      product: request.product,
      launchDate: request.launchDate,
      entity: request.entity,
      isDryRun: request.options.isDryRun,
    });
    request.counters.createdCount++;
    request.createdProducts.push({
      entityLabel: displayName,
      entityFolder: request.entity.folderName,
      emoji: getBeverageEmoji(request.product),
      productName,
      productNumber,
      launchDate: request.launchDate,
    });
  }

  if (shouldSaveImage) {
    syncProductImage({
      product: request.product,
      entity: request.entity,
      productNumber,
      productName,
      launchDate: request.launchDate,
      isDryRun: request.options.isDryRun,
      requiresSaveImageFlag: true,
    });
  }
}

interface EntityImportExecutionRequest {
  calendar: GoogleAppsScript.Calendar.Calendar | null;
  entity: WatchedEntityConfig;
  modeLabel: string;
  options: ImportRunOptions;
  selectProducts: ProductSelector;
  logStartDetails: (allProducts: SystembolagetProduct[], selectedProducts: SystembolagetProduct[]) => void;
  logCompletionDetails: (
    allProducts: SystembolagetProduct[],
    selectedProducts: SystembolagetProduct[],
    counters: ProductCounters
  ) => void;
}

function executeEntityImport(request: EntityImportExecutionRequest): EntityImportOutcome {
  const displayName = getEntityDisplayName(request.entity);

  Logger.log(CONFIG.logSeparator);
  Logger.log(`${displayName.toUpperCase()} - ${request.modeLabel}`);
  Logger.log(CONFIG.logSeparator);
  Logger.log(
    `Search query: "${request.entity.searchQuery}" | Folder: ${request.entity.folderName} | Calendar: ${canSyncCalendar(request.entity)} | SaveImage: ${canSaveImage(request.entity)} | Dry-run: ${request.options.isDryRun}`
  );

  const allProducts = fetchAllProducts(request.entity.searchQuery);
  const selectedProducts = request.selectProducts(allProducts, request.entity);
  request.logStartDetails(allProducts, selectedProducts);

  sortProductsByLaunchDate(selectedProducts);

  const counters: ProductCounters = {
    createdCount: ZERO_COUNT,
    existingCount: ZERO_COUNT,
    missingDateCount: ZERO_COUNT,
    missingNumberCount: ZERO_COUNT,
  };
  const createdProducts: CreatedProductSummary[] = [];

  for (const product of selectedProducts) {
    const launchDate = getLaunchDate(product);
    if (!launchDate) {
      Logger.log(`MISSING RELEASE DATE: ${getProductName(product)}`);
      counters.missingDateCount++;
      continue;
    }

    const productNumber = getProductNumber(product);
    if (!productNumber) {
      Logger.log(`MISSING PRODUCT NUMBER: ${getProductName(product)}`);
      counters.missingNumberCount++;
      continue;
    }

    processWatchedProduct({
      calendar: request.calendar,
      entity: request.entity,
      product,
      launchDate,
      options: request.options,
      counters,
      createdProducts,
    });
  }

  request.logCompletionDetails(allProducts, selectedProducts, counters);

  return {
    createdProducts,
    existingCount: counters.existingCount,
  };
}

interface BatchImportRequest {
  entities: WatchedEntityConfig[];
  options: ImportRunOptions;
  emptyMessage: string;
  modeLabel: string;
  emailSubject?: string;
  selectProducts: ProductSelector;
  logBatchStart: () => void;
  logStartDetails: (allProducts: SystembolagetProduct[], selectedProducts: SystembolagetProduct[]) => void;
  logCompletionDetails: (
    allProducts: SystembolagetProduct[],
    selectedProducts: SystembolagetProduct[],
    counters: ProductCounters
  ) => void;
}

function runWatchedEntitiesBatch(request: BatchImportRequest): void {
  validateConfig({
    requiresDropbox: requiresDropboxForWatchedEntities(request.entities, request.options.isDryRun),
    requiresEmail: !request.options.isDryRun && CONFIG.areEmailNotificationsEnabled,
  });

  if (!request.entities.length) {
    Logger.log(request.emptyMessage);
    return;
  }

  const hasCalendarEntities = request.entities.some(canSyncCalendar);
  const calendar = !request.options.isDryRun && hasCalendarEntities ? getOrCreateCalendar() : null;
  request.logBatchStart();

  const accumulatedCreated: CreatedProductSummary[] = [];
  let totalExistingCount = ZERO_COUNT;

  for (const entity of request.entities) {
    const outcome = executeEntityImport({
      calendar,
      entity,
      modeLabel: request.modeLabel,
      options: request.options,
      selectProducts: request.selectProducts,
      logStartDetails: request.logStartDetails,
      logCompletionDetails: request.logCompletionDetails,
    });
    accumulatedCreated.push(...outcome.createdProducts);
    totalExistingCount += outcome.existingCount;
  }

  if (!request.options.isDryRun && request.emailSubject) {
    sendNotificationEmail({
      subject: request.emailSubject,
      createdProducts: accumulatedCreated,
      existingCount: totalExistingCount,
    });
  }
}

export function runDailyImport(
  entities: WatchedEntityConfig[],
  options: ImportRunOptions,
  emailSubject?: string
): void {
  const minimumDate = getMinimumLookbackDate();
  const minimumDateLabel = formatDate(minimumDate);

  runWatchedEntitiesBatch({
    entities,
    options,
    emailSubject,
    emptyMessage: 'No enabled entities to run for daily import.',
    modeLabel: 'DAILY IMPORT',
    selectProducts: (allProducts, entity) =>
      allProducts.filter(
        (product) => matchesEntity(product, entity) && isOnOrAfterDate(getLaunchDate(product), minimumDate)
      ),
    logBatchStart: () => {
      Logger.log(
        `API filter: launch date from ${minimumDateLabel} onwards. Dry-run: ${options.isDryRun}`
      );
    },
    logStartDetails: (_allProducts, selectedProducts) => {
      Logger.log(`Matched products: ${selectedProducts.length}`);
    },
    logCompletionDetails: (allProducts, selectedProducts, counters) => {
      Logger.log('');
      Logger.log(CONFIG.logSeparator);
      Logger.log('DAILY IMPORT COMPLETED');
      Logger.log(CONFIG.logSeparator);
      Logger.log(`API date filter: from ${minimumDateLabel}`);
      Logger.log(`Products fetched from API: ${allProducts.length}`);
      Logger.log(`Matched products: ${selectedProducts.length}`);
      Logger.log(`Created events: ${counters.createdCount}`);
      Logger.log(`Already existing: ${counters.existingCount}`);
      Logger.log(`Without product number: ${counters.missingNumberCount}`);
      Logger.log(CONFIG.logSeparator);
    },
  });
}

export function runFullImport(
  entities: WatchedEntityConfig[],
  options: ImportRunOptions,
  emailSubject?: string
): void {
  runWatchedEntitiesBatch({
    entities,
    options,
    emailSubject,
    emptyMessage: 'No enabled entities to run for full import.',
    modeLabel: 'FULL IMPORT',
    selectProducts: (allProducts, entity) =>
      allProducts.filter((product) => matchesEntity(product, entity)),
    logBatchStart: () => {
      Logger.log(`Dry-run: ${options.isDryRun}`);
      Logger.log('Fetching products from Systembolaget...');
    },
    logStartDetails: (allProducts, selectedProducts) => {
      Logger.log(`Products after pagination: ${allProducts.length}`);
      Logger.log(`Matched products: ${selectedProducts.length}`);
    },
    logCompletionDetails: (allProducts, selectedProducts, counters) => {
      Logger.log('');
      Logger.log(CONFIG.logSeparator);
      Logger.log('FULL IMPORT COMPLETED');
      Logger.log(CONFIG.logSeparator);
      Logger.log(`Products fetched: ${allProducts.length}`);
      Logger.log(`Matched products: ${selectedProducts.length}`);
      Logger.log(`Created events: ${counters.createdCount}`);
      Logger.log(`Already existing: ${counters.existingCount}`);
      Logger.log(`Without release date: ${counters.missingDateCount}`);
      Logger.log(`Without product number: ${counters.missingNumberCount}`);
      Logger.log(CONFIG.logSeparator);
    },
  });
}

export function runImageImport(
  entities: ImageImportEntityConfig[],
  uploadOptions: ImageUploadOptions
): void {
  const activeEntities = entities.filter(isEntityEnabled);
  const shouldRequireDropbox = CONFIG.isDropboxUploadEnabled && activeEntities.length > ZERO_COUNT;

  validateConfig({
    requiresDropbox: shouldRequireDropbox,
    requiresEmail: false,
  });

  if (!CONFIG.isDropboxUploadEnabled) {
    Logger.log('Dropbox upload is disabled in CONFIG.isDropboxUploadEnabled.');
    return;
  }

  if (!activeEntities.length) {
    Logger.log('No enabled entities in IMAGE_IMPORT_ENTITIES.');
    return;
  }

  const shouldOverwrite = Boolean(uploadOptions.shouldOverwrite);
  for (const entity of activeEntities) {
    const displayName = getEntityDisplayName(entity);
    Logger.log(CONFIG.logSeparator);
    Logger.log(`${displayName.toUpperCase()} - IMAGE IMPORT (overwrite: ${shouldOverwrite})`);
    Logger.log(CONFIG.logSeparator);
    Logger.log(`Search query: "${entity.searchQuery}" | Folder: ${entity.folderName}`);

    const fetchedProducts = fetchAllProducts(entity.searchQuery);
    const matchedProducts = fetchedProducts.filter((product) => matchesEntity(product, entity));
    sortProductsByLaunchDate(matchedProducts);

    Logger.log(`Matched products: ${matchedProducts.length}`);

    for (const product of matchedProducts) {
      const productNumber = getProductNumber(product);
      if (!productNumber) {
        Logger.log(`MISSING PRODUCT NUMBER: ${getProductName(product)}`);
        continue;
      }

      syncProductImage({
        product,
        entity,
        productNumber,
        productName: getProductName(product),
        launchDate: getLaunchDate(product),
        isDryRun: false,
        requiresSaveImageFlag: false,
        uploadOptions,
      });
    }
  }
}