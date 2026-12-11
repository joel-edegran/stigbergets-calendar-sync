import {
  getLaunchDate,
  getProducerName,
  getProductName,
  getProductNameThin,
  matchesSearchQuery,
} from './api';
import {
  ExcludedProductEntry,
  ImageImportEntityConfig,
  PartitionedProducts,
  SystembolagetProduct,
} from './types';

const SORT_BEFORE = -1;
const SORT_AFTER = 1;
const SORT_EQUAL = 0;

export function matchesEntity(
  product: SystembolagetProduct,
  entity: ImageImportEntityConfig
): boolean {
  if (matchesSearchQuery(product, entity.searchQuery)) {
    return true;
  }

  const normalizedQuery = entity.searchQuery.toLowerCase();
  const producerName = String(getProducerName(product) || '').toLowerCase();
  const productName = String(getProductName(product) || '').toLowerCase();
  const thinName = String(getProductNameThin(product) || '').toLowerCase();

  return (
    producerName.includes(normalizedQuery) ||
    productName.includes(normalizedQuery) ||
    thinName.includes(normalizedQuery)
  );
}

export function isOnOrAfterDate(candidateDate: Date | null, minimumDate: Date): boolean {
  if (!candidateDate || Number.isNaN(candidateDate.getTime())) {
    return false;
  }
  return candidateDate.getTime() >= minimumDate.getTime();
}

export function partitionEntityProducts(
  products: SystembolagetProduct[],
  entity: ImageImportEntityConfig
): PartitionedProducts {
  const matched: SystembolagetProduct[] = [];
  const excluded: ExcludedProductEntry[] = [];

  for (const product of products) {
    if (!matchesEntity(product, entity)) {
      excluded.push({ product, reason: 'No match for entity filter' });
      continue;
    }

    if (!getLaunchDate(product)) {
      excluded.push({ product, reason: 'Missing launch date' });
      continue;
    }

    matched.push(product);
  }

  return { matched, excluded };
}

export function sortProductsByLaunchDate(products: SystembolagetProduct[]): void {
  products.sort((firstProduct, secondProduct) => {
    const firstDate = getLaunchDate(firstProduct);
    const secondDate = getLaunchDate(secondProduct);

    if (!firstDate && !secondDate) {
      return SORT_EQUAL;
    }
    if (!firstDate) {
      return SORT_AFTER;
    }
    if (!secondDate) {
      return SORT_BEFORE;
    }

    return firstDate.getTime() - secondDate.getTime();
  });
}