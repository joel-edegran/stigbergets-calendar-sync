export interface ImageImportEntityConfig {
  identifier: string;
  searchQuery: string;
  folderName: string;
  isEnabled: boolean;
  displayName?: string;
}

export interface WatchedEntityConfig extends ImageImportEntityConfig {
  hasCalendarSync?: boolean;
  hasImageSave?: boolean;
  eventPrefix?: string;
}

export interface ProductImageEntry {
  imageUrl?: string;
  url?: string;
  filePath?: string;
  fileType?: string;
}

export interface ProductImageModule {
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
  images?: ProductImageEntry[];
  imageModules?: ProductImageModule;
  [key: string]: unknown;
}

export interface ImportRunOptions {
  isDryRun: boolean;
}

export interface ImageUploadOptions {
  shouldOverwrite?: boolean;
  shouldSkipExisting?: boolean;
}

export interface CreatedProductSummary {
  entityLabel: string;
  entityFolder: string;
  emoji: string;
  productName: string;
  productNumber: string;
  launchDate: Date;
}

export interface EntityImportOutcome {
  createdProducts: CreatedProductSummary[];
  existingCount: number;
}

export interface ExcludedProductEntry {
  product: SystembolagetProduct;
  reason: string;
}

export interface PartitionedProducts {
  matched: SystembolagetProduct[];
  excluded: ExcludedProductEntry[];
}