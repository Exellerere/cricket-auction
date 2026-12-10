import { calculateMaxSafeBid } from './rules-engine';
import type {
  AuctionTeamState,
  CurrencyConfig,
  TeamPurseSummary,
} from './types';

/**
 * Computes full financial and squad slot metrics for a team.
 */
export function computeTeamPurseSummary(
  team: AuctionTeamState,
  minPoolBasePrice: number,
  enforceMinSquadReserve = true,
  maxBidCap: number | null = null
): TeamPurseSummary {
  const slotsRemainingToMin = Math.max(0, team.minSquadSize - team.squadCount);
  const slotsRemainingToMax = Math.max(0, team.maxSquadSize - team.squadCount);
  const overseasSlotsRemaining = Math.max(0, team.maxOverseas - team.overseasCount);

  const slotsAfterNext = Math.max(0, team.minSquadSize - (team.squadCount + 1));
  const reservedForMinSquad = enforceMinSquadReserve
    ? slotsAfterNext * Math.max(0, minPoolBasePrice)
    : 0;

  const maxSafeBid = calculateMaxSafeBid(
    team,
    minPoolBasePrice,
    enforceMinSquadReserve,
    maxBidCap
  );

  const spentPercentage =
    team.initialBudget > 0
      ? Number(((team.totalSpent / team.initialBudget) * 100).toFixed(1))
      : 0;

  const averageSpendPerPlayer =
    team.squadCount > 0 ? Math.round(team.totalSpent / team.squadCount) : 0;

  return {
    teamId: team.id,
    initialBudget: team.initialBudget,
    remainingPurse: team.remainingPurse,
    totalSpent: team.totalSpent,
    spentPercentage,
    squadCount: team.squadCount,
    minSquadSize: team.minSquadSize,
    maxSquadSize: team.maxSquadSize,
    slotsRemainingToMin,
    slotsRemainingToMax,
    overseasCount: team.overseasCount,
    maxOverseas: team.maxOverseas,
    overseasSlotsRemaining,
    reservedForMinSquad,
    maxSafeBid,
    averageSpendPerPlayer,
  };
}

/**
 * Formats auction monetary values cleanly according to tournament currency configuration.
 */
export function formatAuctionCurrency(
  amount: number,
  currency: CurrencyConfig = { code: 'INR', symbol: '₹', notation: 'indian_cr_lakh' }
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const sign = safeAmount < 0 ? '-' : '';
  const abs = Math.abs(safeAmount);
  const sym = currency.symbol;

  if (currency.notation === 'indian_cr_lakh') {
    if (abs >= 10_000_000) {
      const cr = abs / 10_000_000;
      const formatted = Number.isInteger(cr) ? cr.toFixed(0) : cr.toFixed(2).replace(/\.?0+$/, '');
      return `${sign}${sym}${formatted} Cr`;
    }
    if (abs >= 100_000) {
      const lakh = abs / 100_000;
      const formatted = Number.isInteger(lakh) ? lakh.toFixed(0) : lakh.toFixed(2).replace(/\.?0+$/, '');
      return `${sign}${sym}${formatted} L`;
    }
    if (abs >= 1_000) {
      return `${sign}${sym}${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    }
    return `${sign}${sym}${abs.toLocaleString('en-IN')}`;
  }

  if (currency.notation === 'compact') {
    if (abs >= 1_000_000) {
      return `${sign}${sym}${(abs / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
    }
    if (abs >= 1_000) {
      return `${sign}${sym}${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    }
  }

  if (currency.code === 'PTS') {
    return `${sign}${abs.toLocaleString('en-US')} PTS`;
  }

  return `${sign}${sym}${abs.toLocaleString('en-US')}`;
}
