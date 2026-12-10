import type {
  AuctionOrderMode,
  AuctionPlayerRegistration,
} from './types';

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function shuffleWithSeed<T>(items: T[], seed?: number): T[] {
  const copy = [...items];
  const rand = seed !== undefined ? seededRandom(seed) : Math.random;
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates an ordered auction queue from eligible (`upcoming` or `reopened`) registrations.
 */
export function buildAuctionQueue(
  registrations: AuctionPlayerRegistration[],
  mode: AuctionOrderMode,
  seed?: number
): AuctionPlayerRegistration[] {
  const eligible = registrations.filter(
    (r) => r.status === 'upcoming' || r.status === 'reopened'
  );

  if (mode === 'manual') {
    return [...eligible].sort((a, b) => {
      const orderA = a.manualOrderIndex ?? Number.MAX_SAFE_INTEGER;
      const orderB = b.manualOrderIndex ?? Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return a.fullName.localeCompare(b.fullName);
    });
  }

  if (mode === 'randomised') {
    return shuffleWithSeed(eligible, seed);
  }

  if (mode === 'base_price_desc') {
    return [...eligible].sort((a, b) => {
      if (b.basePrice !== a.basePrice) return b.basePrice - a.basePrice;
      return a.fullName.localeCompare(b.fullName);
    });
  }

  // Default: 'category_wise' — groups by categorySortOrder, then shuffles within each category
  const byCategory = new Map<string, { order: number; items: AuctionPlayerRegistration[] }>();
  for (const item of eligible) {
    const key = item.categoryName || 'Uncategorised';
    const existing = byCategory.get(key);
    const sortOrder = item.categorySortOrder ?? 999;
    if (existing) {
      existing.items.push(item);
      existing.order = Math.min(existing.order, sortOrder);
    } else {
      byCategory.set(key, { order: sortOrder, items: [item] });
    }
  }

  const orderedCategories = [...byCategory.values()].sort((a, b) => a.order - b.order);
  const result: AuctionPlayerRegistration[] = [];

  orderedCategories.forEach((group, idx) => {
    const groupSeed = seed !== undefined ? seed + idx * 97 : undefined;
    result.push(...shuffleWithSeed(group.items, groupSeed));
  });

  return result;
}

/**
 * Selects players eligible for an unsold re-auction round.
 */
export function buildUnsoldRoundQueue(
  registrations: AuctionPlayerRegistration[],
  policy: 'single_reauction' | 'unlimited_reauction' | 'no_reauction',
  seed?: number
): AuctionPlayerRegistration[] {
  if (policy === 'no_reauction') {
    return [];
  }
  const unsold = registrations.filter((r) => r.status === 'unsold');
  return shuffleWithSeed(unsold, seed);
}
