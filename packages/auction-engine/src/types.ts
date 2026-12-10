export type BattingHand = 'right' | 'left';

export type BowlerType =
  | 'fast'
  | 'fast_medium'
  | 'medium'
  | 'off_break'
  | 'leg_break'
  | 'orthodox'
  | 'chinaman';

export type PlayerPrimaryRole =
  | 'batsman'
  | 'bowler'
  | 'all_rounder'
  | 'wicketkeeper';

export type PlayerOrigin = 'domestic' | 'overseas';

export type PlayerAuctionStatus =
  | 'upcoming'
  | 'in_auction'
  | 'sold'
  | 'unsold'
  | 'withdrawn'
  | 'retained'
  | 'reopened';

export type AuctionFormat =
  | 'traditional'
  | 'auctioneer_led'
  | 'team_rep_live'
  | 'mock';

export type AuctionSessionStatus = 'draft' | 'live' | 'paused' | 'completed';

export type AuctionOrderMode =
  | 'category_wise'
  | 'randomised'
  | 'base_price_desc'
  | 'manual';

export type BidSource = 'auctioneer' | 'team_rep' | 'admin' | 'rtm';

export type UserRole =
  | 'super_admin'
  | 'org_admin'
  | 'tournament_admin'
  | 'auctioneer'
  | 'team_owner'
  | 'team_rep'
  | 'viewer';

export interface IncrementTier {
  upToAmount: number | null; // null = infinity (top slab)
  increment: number;
}

export interface CurrencyConfig {
  code: 'INR' | 'USD' | 'GBP' | 'AUD' | 'PTS';
  symbol: string;
  notation: 'indian_cr_lakh' | 'compact' | 'standard';
}

export interface CategoryConstraint {
  categoryName: string;
  minRequired: number;
  maxAllowed: number | null;
}

export interface AuctionConfigRules {
  auctionName: string;
  format: AuctionFormat;
  currency: CurrencyConfig;
  defaultBasePrice: number;
  defaultTeamPurse?: number;
  incrementMode?: 'flat' | 'tiered';
  minBidIncrement: number;
  incrementTiers: IncrementTier[];
  maxBidCap: number | null;
  timerSeconds: number;
  resetOnBidSeconds: number;
  warningThresholdSeconds: number;
  allowTeamRepBidding: boolean;
  allowRtm: boolean;
  maxRtmPerTeam: number;
  allowRetentions: boolean;
  unsoldRoundPolicy: 'single_reauction' | 'unlimited_reauction' | 'no_reauction';
  orderMode: AuctionOrderMode;
  enforceMinSquadReserve: boolean;
}

export interface AuctionTeamState {
  id: string;
  name: string;
  shortCode: string;
  initialBudget: number;
  remainingPurse: number;
  totalSpent: number;
  minSquadSize: number;
  maxSquadSize: number;
  maxOverseas: number;
  rtmRemaining: number;
  squadCount: number;
  overseasCount: number;
  categoryCounts: Record<string, number>;
  categoryLimits: Record<string, { min?: number; max?: number }>;
}

export interface AuctionPlayerRegistration {
  registrationId: string;
  playerId: string;
  fullName: string;
  primaryRole: PlayerPrimaryRole;
  secondaryRole?: string;
  isWicketkeeper: boolean;
  origin: PlayerOrigin;
  categoryId?: string;
  categoryName: string;
  categorySortOrder?: number;
  basePrice: number;
  status: PlayerAuctionStatus;
  manualOrderIndex?: number;
}

export interface AuctionSessionSnapshot {
  sessionId: string;
  status: AuctionSessionStatus;
  currentPlayer: AuctionPlayerRegistration | null;
  currentBidAmount: number;
  currentHighestTeamId: string | null;
  previousBidAmount: number | null;
  bidCount: number;
  timerExpiresAtMs: number | null;
  nowMs: number;
}

export interface BidValidationRequest {
  session: AuctionSessionSnapshot;
  team: AuctionTeamState;
  rules: AuctionConfigRules;
  proposedAmount: number;
  source: BidSource;
  minPoolBasePrice?: number;
  bypassTimerCheck?: boolean;
}

export interface BidValidationResult {
  valid: boolean;
  code?:
    | 'SESSION_NOT_LIVE'
    | 'NO_ACTIVE_PLAYER'
    | 'PLAYER_NOT_ELIGIBLE'
    | 'TIMER_EXPIRED'
    | 'TEAM_REP_DISABLED'
    | 'ALREADY_HIGHEST_BIDDER'
    | 'BID_TOO_LOW'
    | 'INVALID_INCREMENT'
    | 'EXCEEDS_MAX_BID_CAP'
    | 'INSUFFICIENT_PURSE'
    | 'MIN_SQUAD_RESERVE_VIOLATION'
    | 'SQUAD_FULL'
    | 'OVERSEAS_LIMIT_REACHED'
    | 'CATEGORY_LIMIT_REACHED';
  reason?: string;
  requiredMinBid: number;
  requiredIncrement: number;
  maxSafeBid: number;
}

export interface TeamPurseSummary {
  teamId: string;
  initialBudget: number;
  remainingPurse: number;
  totalSpent: number;
  spentPercentage: number;
  squadCount: number;
  minSquadSize: number;
  maxSquadSize: number;
  slotsRemainingToMin: number;
  slotsRemainingToMax: number;
  overseasCount: number;
  maxOverseas: number;
  overseasSlotsRemaining: number;
  reservedForMinSquad: number;
  maxSafeBid: number;
  averageSpendPerPlayer: number;
}

export const DEFAULT_AUCTION_RULES: AuctionConfigRules = {
  auctionName: 'Premier League Auction',
  format: 'traditional',
  currency: {
    code: 'INR',
    symbol: '₹',
    notation: 'indian_cr_lakh',
  },
  defaultBasePrice: 2000000, // ₹20L
  defaultTeamPurse: 100000000, // ₹10 Cr
  incrementMode: 'tiered',
  minBidIncrement: 500000, // ₹5L
  incrementTiers: [
    { upToAmount: 10000000, increment: 500000 },   // Up to ₹1 Cr -> +₹5L
    { upToAmount: 50000000, increment: 1000000 },  // ₹1 Cr - ₹5 Cr -> +₹10L
    { upToAmount: null, increment: 2500000 },      // Above ₹5 Cr -> +₹25L
  ],
  maxBidCap: null,
  timerSeconds: 20,
  resetOnBidSeconds: 15,
  warningThresholdSeconds: 5,
  allowTeamRepBidding: true,
  allowRtm: true,
  maxRtmPerTeam: 2,
  allowRetentions: true,
  unsoldRoundPolicy: 'single_reauction',
  orderMode: 'category_wise',
  enforceMinSquadReserve: true,
};
