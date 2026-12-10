/* eslint-disable no-console */
import assert from 'node:assert/strict';
import {
  DEFAULT_AUCTION_RULES,
  validateBid,
  getMinimumNextBid,
  computeTeamPurseSummary,
  type AuctionTeamState,
  type AuctionPlayerRegistration,
  type AuctionSessionSnapshot,
} from '../index';

function runAuctionStressSimulation() {
  const teams: AuctionTeamState[] = Array.from({ length: 8 }, (_, idx) => ({
    id: `team_${idx + 1}`,
    name: `Franchise ${idx + 1}`,
    shortCode: `F${idx + 1}`,
    initialBudget: 100_000_000,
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
  }));

  const players: AuctionPlayerRegistration[] = Array.from({ length: 180 }, (_, i) => ({
    registrationId: `reg_${i + 1}`,
    playerId: `plr_${i + 1}`,
    fullName: `Player ${i + 1}`,
    primaryRole: i % 4 === 0 ? 'wicketkeeper' : i % 3 === 0 ? 'all_rounder' : i % 2 === 0 ? 'bowler' : 'batsman',
    isWicketkeeper: i % 4 === 0,
    origin: i % 3 === 0 ? 'overseas' : 'domestic',
    categoryName: i < 20 ? 'Marquee' : i < 80 ? 'Category A' : 'Category B',
    basePrice: i < 20 ? 10_000_000 : i < 80 ? 5_000_000 : 2_000_000,
    status: 'in_auction',
  }));

  let totalSold = 0;
  let totalUnsold = 0;
  let bidValidations = 0;

  for (const player of players) {
    const session: AuctionSessionSnapshot = {
      sessionId: 'stress_session',
      status: 'live',
      currentPlayer: player,
      currentBidAmount: 0,
      currentHighestTeamId: null,
      previousBidAmount: null,
      bidCount: 0,
      timerExpiresAtMs: Date.now() + 20_000,
      nowMs: Date.now(),
    };

    // Simulate multi-team competitive bidding rounds
    for (let round = 0; round < 12; round++) {
      const team = teams[(round + player.playerId.length) % teams.length];
      const { requiredMinBid } = getMinimumNextBid(
        session.currentBidAmount,
        player.basePrice,
        session.bidCount,
        DEFAULT_AUCTION_RULES
      );

      const res = validateBid({
        session,
        team,
        rules: DEFAULT_AUCTION_RULES,
        proposedAmount: requiredMinBid,
        source: 'team_rep',
        minPoolBasePrice: 2_000_000,
      });
      bidValidations++;

      if (res.valid) {
        session.previousBidAmount = session.bidCount > 0 ? session.currentBidAmount : null;
        session.currentBidAmount = requiredMinBid;
        session.currentHighestTeamId = team.id;
        session.bidCount += 1;
      }
    }

    if (session.bidCount > 0 && session.currentHighestTeamId) {
      const winner = teams.find((t) => t.id === session.currentHighestTeamId)!;
      winner.remainingPurse -= session.currentBidAmount;
      winner.totalSpent += session.currentBidAmount;
      winner.squadCount += 1;
      if (player.origin === 'overseas') winner.overseasCount += 1;
      assert.ok(winner.remainingPurse >= 0, 'Purse must never go negative');
      assert.ok(winner.squadCount <= winner.maxSquadSize, 'Squad must never exceed max');
      assert.ok(winner.overseasCount <= winner.maxOverseas, 'Overseas must never exceed max');
      totalSold++;
    } else {
      totalUnsold++;
    }
  }

  for (const team of teams) {
    const summary = computeTeamPurseSummary(team, 2_000_000);
    assert.equal(summary.remainingPurse + summary.totalSpent, summary.initialBudget);
  }

  console.log(
    `Stress audit passed: ${players.length} players (${totalSold} sold, ${totalUnsold} unsold), ${bidValidations} bid validations, zero purse/squad invariant violations.`
  );
}

runAuctionStressSimulation();
