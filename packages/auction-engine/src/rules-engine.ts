import type {
  AuctionConfigRules,
  AuctionTeamState,
  BidValidationRequest,
  BidValidationResult,
  IncrementTier,
} from './types';

/**
 * Resolves the required bid increment for a given current bid amount based on
 * configurable increment tiers. Falls back to `fallbackIncrement` if no tier matches.
 */
export function getRequiredIncrement(
  currentBid: number,
  tiers: IncrementTier[] | undefined,
  fallbackIncrement: number
): number {
  if (!tiers || tiers.length === 0) {
    return Math.max(1, fallbackIncrement);
  }

  const sorted = [...tiers].sort((a, b) => {
    if (a.upToAmount === null) return 1;
    if (b.upToAmount === null) return -1;
    return a.upToAmount - b.upToAmount;
  });

  for (const tier of sorted) {
    if (tier.upToAmount === null || currentBid < tier.upToAmount) {
      return Math.max(1, tier.increment);
    }
  }

  return Math.max(1, fallbackIncrement);
}

/**
 * Computes the minimum legal next bid.
 * If no bids have been placed yet (`bidCount === 0`), the opening bid is `basePrice`.
 */
export function getMinimumNextBid(
  currentBidAmount: number,
  basePrice: number,
  bidCount: number,
  rules: Pick<AuctionConfigRules, 'incrementTiers' | 'minBidIncrement' | 'incrementMode'>
): { requiredMinBid: number; requiredIncrement: number } {
  if (bidCount <= 0 || currentBidAmount <= 0) {
    return {
      requiredMinBid: Math.max(0, basePrice),
      requiredIncrement: 0,
    };
  }

  const increment =
    rules.incrementMode === 'flat'
      ? Math.max(1, rules.minBidIncrement)
      : getRequiredIncrement(
          currentBidAmount,
          rules.incrementTiers,
          rules.minBidIncrement
        );

  return {
    requiredMinBid: currentBidAmount + increment,
    requiredIncrement: increment,
  };
}

/**
 * Computes the maximum safe bid a team can place without violating its
 * remaining purse or minimum squad size reserve requirement.
 */
export function calculateMaxSafeBid(
  team: Pick<AuctionTeamState, 'remainingPurse' | 'minSquadSize' | 'squadCount'>,
  minPoolBasePrice: number,
  enforceMinSquadReserve: boolean,
  maxBidCap: number | null
): number {
  let cap = Math.max(0, team.remainingPurse);

  if (enforceMinSquadReserve) {
    // Slots still needed AFTER acquiring the current player
    const slotsNeededAfterThis = Math.max(0, team.minSquadSize - (team.squadCount + 1));
    const reserveNeeded = slotsNeededAfterThis * Math.max(0, minPoolBasePrice);
    cap = Math.max(0, team.remainingPurse - reserveNeeded);
  }

  if (maxBidCap !== null && maxBidCap > 0) {
    cap = Math.min(cap, maxBidCap);
  }

  return cap;
}

/**
 * Validates a bid against all tournament rules, squad constraints, budget reserves,
 * timer status, and duplicate/self-outbid safeguards.
 */
export function validateBid(request: BidValidationRequest): BidValidationResult {
  const {
    session,
    team,
    rules,
    proposedAmount,
    source,
    minPoolBasePrice = rules.defaultBasePrice,
    bypassTimerCheck = false,
  } = request;

  const currentPlayer = session.currentPlayer;
  const basePrice = currentPlayer?.basePrice ?? rules.defaultBasePrice;

  const { requiredMinBid, requiredIncrement } = getMinimumNextBid(
    session.currentBidAmount,
    basePrice,
    session.bidCount,
    rules
  );

  const maxSafeBid = calculateMaxSafeBid(
    team,
    minPoolBasePrice,
    rules.enforceMinSquadReserve,
    rules.maxBidCap
  );

  if (session.status !== 'live') {
    return {
      valid: false,
      code: 'SESSION_NOT_LIVE',
      reason: `Auction session is currently "${session.status}", not live.`,
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (!currentPlayer) {
    return {
      valid: false,
      code: 'NO_ACTIVE_PLAYER',
      reason: 'No player is currently on the auction block.',
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (currentPlayer.status !== 'in_auction' && currentPlayer.status !== 'reopened') {
    return {
      valid: false,
      code: 'PLAYER_NOT_ELIGIBLE',
      reason: `Player status "${currentPlayer.status}" is not open for bidding.`,
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (
    !bypassTimerCheck &&
    source !== 'auctioneer' &&
    source !== 'admin' &&
    session.timerExpiresAtMs !== null &&
    session.nowMs > session.timerExpiresAtMs
  ) {
    return {
      valid: false,
      code: 'TIMER_EXPIRED',
      reason: 'Bidding timer has expired for this player.',
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (source === 'team_rep' && !rules.allowTeamRepBidding) {
    return {
      valid: false,
      code: 'TEAM_REP_DISABLED',
      reason: 'Direct team representative bidding is disabled for this auction format.',
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (
    session.bidCount > 0 &&
    session.currentHighestTeamId &&
    session.currentHighestTeamId === team.id &&
    source !== 'rtm'
  ) {
    return {
      valid: false,
      code: 'ALREADY_HIGHEST_BIDDER',
      reason: `${team.name} already holds the highest bid.`,
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (team.squadCount >= team.maxSquadSize) {
    return {
      valid: false,
      code: 'SQUAD_FULL',
      reason: `${team.name} has reached maximum squad size (${team.maxSquadSize}).`,
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (currentPlayer.origin === 'overseas' && team.overseasCount >= team.maxOverseas) {
    return {
      valid: false,
      code: 'OVERSEAS_LIMIT_REACHED',
      reason: `${team.name} has reached its overseas player limit (${team.maxOverseas}).`,
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  const categoryLimit = team.categoryLimits?.[currentPlayer.categoryName];
  if (categoryLimit?.max !== undefined && categoryLimit.max !== null) {
    const currentCatCount = team.categoryCounts?.[currentPlayer.categoryName] ?? 0;
    if (currentCatCount >= categoryLimit.max) {
      return {
        valid: false,
        code: 'CATEGORY_LIMIT_REACHED',
        reason: `${team.name} has reached the limit (${categoryLimit.max}) for category "${currentPlayer.categoryName}".`,
        requiredMinBid,
        requiredIncrement,
        maxSafeBid,
      };
    }
  }

  if (proposedAmount < requiredMinBid) {
    return {
      valid: false,
      code: session.bidCount > 0 ? 'INVALID_INCREMENT' : 'BID_TOO_LOW',
      reason: `Bid must be at least ${requiredMinBid}.`,
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (rules.maxBidCap !== null && rules.maxBidCap > 0 && proposedAmount > rules.maxBidCap) {
    return {
      valid: false,
      code: 'EXCEEDS_MAX_BID_CAP',
      reason: `Bid exceeds tournament maximum bid cap (${rules.maxBidCap}).`,
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (proposedAmount > team.remainingPurse) {
    return {
      valid: false,
      code: 'INSUFFICIENT_PURSE',
      reason: `${team.name} only has ${team.remainingPurse} remaining.`,
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  if (rules.enforceMinSquadReserve && proposedAmount > maxSafeBid) {
    return {
      valid: false,
      code: 'MIN_SQUAD_RESERVE_VIOLATION',
      reason: `Bid exceeds max safe bid (${maxSafeBid}) needed to complete minimum squad size (${team.minSquadSize}).`,
      requiredMinBid,
      requiredIncrement,
      maxSafeBid,
    };
  }

  return {
    valid: true,
    requiredMinBid,
    requiredIncrement,
    maxSafeBid,
  };
}
