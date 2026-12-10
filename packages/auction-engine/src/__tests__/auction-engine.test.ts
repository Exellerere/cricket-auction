import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUCTION_RULES,
  validateBid,
  getMinimumNextBid,
  calculateMaxSafeBid,
  computeTeamPurseSummary,
  formatAuctionCurrency,
  buildAuctionQueue,
  buildUnsoldRoundQueue,
  type AuctionTeamState,
  type AuctionPlayerRegistration,
  type AuctionSessionSnapshot,
} from '../index';

const baseTeam = (overrides: Partial<AuctionTeamState> = {}): AuctionTeamState => ({
  id: 'team_a',
  name: 'Mumbai Mavericks',
  shortCode: 'MM',
  initialBudget: 100_000_000, // 10 Cr
  remainingPurse: 100_000_000,
  totalSpent: 0,
  minSquadSize: 15,
  maxSquadSize: 22,
  maxOverseas: 8,
  rtmRemaining: 2,
  squadCount: 0,
  overseasCount: 0,
  categoryCounts: {},
  categoryLimits: {},
  ...overrides,
});

const basePlayer = (overrides: Partial<AuctionPlayerRegistration> = {}): AuctionPlayerRegistration => ({
  registrationId: 'reg_1',
  playerId: 'plr_1',
  fullName: 'Virat Sharma',
  primaryRole: 'batsman',
  isWicketkeeper: false,
  origin: 'domestic',
  categoryName: 'Marquee',
  categorySortOrder: 1,
  basePrice: 2_000_000, // 20L
  status: 'in_auction',
  ...overrides,
});

const baseSession = (overrides: Partial<AuctionSessionSnapshot> = {}): AuctionSessionSnapshot => ({
  sessionId: 'sess_1',
  status: 'live',
  currentPlayer: basePlayer(),
  currentBidAmount: 0,
  currentHighestTeamId: null,
  previousBidAmount: null,
  bidCount: 0,
  timerExpiresAtMs: 2_000_000,
  nowMs: 1_990_000,
  ...overrides,
});

test('Opening bid starts at player base price and subsequent bids follow tiered increments', () => {
  const open = getMinimumNextBid(0, 2_000_000, 0, DEFAULT_AUCTION_RULES);
  assert.equal(open.requiredMinBid, 2_000_000);
  assert.equal(open.requiredIncrement, 0);

  const mid = getMinimumNextBid(5_000_000, 2_000_000, 3, DEFAULT_AUCTION_RULES);
  assert.equal(mid.requiredIncrement, 500_000);
  assert.equal(mid.requiredMinBid, 5_500_000);

  const high = getMinimumNextBid(10_000_000, 2_000_000, 10, DEFAULT_AUCTION_RULES);
  assert.equal(high.requiredIncrement, 1_000_000);
  assert.equal(high.requiredMinBid, 11_000_000);

  const mega = getMinimumNextBid(50_000_000, 2_000_000, 30, DEFAULT_AUCTION_RULES);
  assert.equal(mega.requiredIncrement, 2_500_000);
  assert.equal(mega.requiredMinBid, 52_500_000);

  const flat = getMinimumNextBid(50_000_000, 2_000_000, 30, {
    incrementMode: 'flat',
    minBidIncrement: 500_000,
    incrementTiers: DEFAULT_AUCTION_RULES.incrementTiers,
  });
  assert.equal(flat.requiredIncrement, 500_000);
  assert.equal(flat.requiredMinBid, 50_500_000);
});

test('Validates opening and raising bids while preventing same-team outbid', () => {
  const team = baseTeam();
  const res1 = validateBid({
    session: baseSession(),
    team,
    rules: DEFAULT_AUCTION_RULES,
    proposedAmount: 2_000_000,
    source: 'team_rep',
  });
  assert.equal(res1.valid, true);

  const resSelf = validateBid({
    session: baseSession({
      currentBidAmount: 2_000_000,
      currentHighestTeamId: 'team_a',
      bidCount: 1,
    }),
    team,
    rules: DEFAULT_AUCTION_RULES,
    proposedAmount: 2_500_000,
    source: 'team_rep',
  });
  assert.equal(resSelf.valid, false);
  assert.equal(resSelf.code, 'ALREADY_HIGHEST_BIDDER');
});

test('Enforces min squad reserve so teams cannot overspend remaining slots', () => {
  // Team has 30L left, squadCount 13, minSquadSize 15 -> needs 1 slot after this player at 20L -> maxSafeBid = 10L
  const team = baseTeam({
    remainingPurse: 3_000_000,
    totalSpent: 97_000_000,
    squadCount: 13,
    minSquadSize: 15,
  });

  const maxSafe = calculateMaxSafeBid(team, 2_000_000, true, null);
  assert.equal(maxSafe, 1_000_000);

  const res = validateBid({
    session: baseSession({ currentPlayer: basePlayer({ basePrice: 2_000_000 }) }),
    team,
    rules: DEFAULT_AUCTION_RULES,
    proposedAmount: 2_000_000,
    source: 'team_rep',
    minPoolBasePrice: 2_000_000,
  });
  assert.equal(res.valid, false);
  assert.equal(res.code, 'MIN_SQUAD_RESERVE_VIOLATION');
});

test('Enforces overseas limit, squad max limit, category limit, and timer expiry', () => {
  const overseasFull = baseTeam({ overseasCount: 8, maxOverseas: 8 });
  const r1 = validateBid({
    session: baseSession({ currentPlayer: basePlayer({ origin: 'overseas' }) }),
    team: overseasFull,
    rules: DEFAULT_AUCTION_RULES,
    proposedAmount: 2_000_000,
    source: 'team_rep',
  });
  assert.equal(r1.valid, false);
  assert.equal(r1.code, 'OVERSEAS_LIMIT_REACHED');

  const squadFull = baseTeam({ squadCount: 22, maxSquadSize: 22 });
  const r2 = validateBid({
    session: baseSession(),
    team: squadFull,
    rules: DEFAULT_AUCTION_RULES,
    proposedAmount: 2_000_000,
    source: 'team_rep',
  });
  assert.equal(r2.valid, false);
  assert.equal(r2.code, 'SQUAD_FULL');

  const catFull = baseTeam({
    categoryCounts: { Marquee: 2 },
    categoryLimits: { Marquee: { max: 2 } },
  });
  const r3 = validateBid({
    session: baseSession(),
    team: catFull,
    rules: DEFAULT_AUCTION_RULES,
    proposedAmount: 2_000_000,
    source: 'team_rep',
  });
  assert.equal(r3.valid, false);
  assert.equal(r3.code, 'CATEGORY_LIMIT_REACHED');

  const expiredRep = validateBid({
    session: baseSession({ timerExpiresAtMs: 1_000_000, nowMs: 1_005_000 }),
    team: baseTeam(),
    rules: DEFAULT_AUCTION_RULES,
    proposedAmount: 2_000_000,
    source: 'team_rep',
  });
  assert.equal(expiredRep.valid, false);
  assert.equal(expiredRep.code, 'TIMER_EXPIRED');

  // Auctioneer can override expired clock
  const expiredAuctioneer = validateBid({
    session: baseSession({ timerExpiresAtMs: 1_000_000, nowMs: 1_005_000 }),
    team: baseTeam(),
    rules: DEFAULT_AUCTION_RULES,
    proposedAmount: 2_000_000,
    source: 'auctioneer',
  });
  assert.equal(expiredAuctioneer.valid, true);
});

test('Computes purse summary and formats currencies cleanly', () => {
  const summary = computeTeamPurseSummary(
    baseTeam({ remainingPurse: 45_000_000, totalSpent: 55_000_000, squadCount: 10 }),
    2_000_000
  );
  assert.equal(summary.slotsRemainingToMin, 5);
  assert.equal(summary.reservedForMinSquad, 8_000_000);
  assert.equal(summary.maxSafeBid, 37_000_000);
  assert.equal(summary.spentPercentage, 55);

  assert.equal(formatAuctionCurrency(2_000_000), '₹20 L');
  assert.equal(formatAuctionCurrency(15_000_000), '₹1.5 Cr');
  assert.equal(
    formatAuctionCurrency(250_000, { code: 'USD', symbol: '$', notation: 'compact' }),
    '$250K'
  );
});

test('Builds category-wise, manual, and unsold re-auction queues deterministically', () => {
  const pool: AuctionPlayerRegistration[] = [
    basePlayer({ registrationId: 'r1', fullName: 'A', categoryName: 'Set B', categorySortOrder: 2, status: 'upcoming', manualOrderIndex: 2 }),
    basePlayer({ registrationId: 'r2', fullName: 'B', categoryName: 'Marquee', categorySortOrder: 1, status: 'upcoming', manualOrderIndex: 1 }),
    basePlayer({ registrationId: 'r3', fullName: 'C', categoryName: 'Marquee', categorySortOrder: 1, status: 'sold' }),
    basePlayer({ registrationId: 'r4', fullName: 'D', categoryName: 'Set C', categorySortOrder: 3, status: 'unsold' }),
  ];

  const catQueue = buildAuctionQueue(pool, 'category_wise', 42);
  assert.deepEqual(
    catQueue.map((p) => p.registrationId),
    ['r2', 'r1']
  );

  const manualQueue = buildAuctionQueue(pool, 'manual');
  assert.deepEqual(
    manualQueue.map((p) => p.registrationId),
    ['r2', 'r1']
  );

  const unsoldQueue = buildUnsoldRoundQueue(pool, 'single_reauction', 42);
  assert.deepEqual(
    unsoldQueue.map((p) => p.registrationId),
    ['r4']
  );
  assert.equal(buildUnsoldRoundQueue(pool, 'no_reauction').length, 0);
});
