/* eslint-disable no-console */
import assert from 'node:assert/strict';
import {
  DEFAULT_AUCTION_RULES,
  validateBid,
  getMinimumNextBid,
  calculateMaxSafeBid,
  computeTeamPurseSummary,
  buildAuctionQueue,
  buildUnsoldRoundQueue,
  formatAuctionCurrency,
  type AuctionConfigRules,
  type AuctionTeamState,
  type AuctionPlayerRegistration,
  type AuctionSessionSnapshot,
  type AuctionOrderMode,
} from '../index';

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function runTenThousandMockAuctions() {
  const TOTAL_AUCTIONS = 10_500;
  const rand = lcg(20261210);

  let totalPlayersAuctioned = 0;
  let totalBidsAttempted = 0;
  let totalBidsAccepted = 0;
  let totalBidsRejected = 0;
  let totalSold = 0;
  let totalUnsold = 0;
  let totalReopenedSold = 0;
  let totalRtmUsed = 0;

  const orderModes: AuctionOrderMode[] = [
    'category_wise',
    'randomised',
    'base_price_desc',
    'manual',
  ];

  const startTime = Date.now();

  for (let auctionIdx = 0; auctionIdx < TOTAL_AUCTIONS; auctionIdx++) {
    const numTeams = 4 + Math.floor(rand() * 7); // 4..10 teams
    const budget = (50 + Math.floor(rand() * 100)) * 1_000_000; // 5 Cr .. 15 Cr
    const minSquad = 5 + Math.floor(rand() * 5); // 5..9
    const maxSquad = minSquad + 3 + Math.floor(rand() * 5);
    const maxOverseas = Math.max(1, Math.floor(maxSquad * 0.4));
    const useFlatIncrement = auctionIdx % 2 === 0;
    const flatInc = (1 + Math.floor(rand() * 5)) * 500_000;
    const maxBidCap = auctionIdx % 5 === 0 ? Math.floor(budget * 0.4) : null;

    const rules: AuctionConfigRules = {
      ...DEFAULT_AUCTION_RULES,
      format: auctionIdx % 4 === 0 ? 'mock' : auctionIdx % 3 === 0 ? 'team_rep_live' : 'traditional',
      minBidIncrement: flatInc,
      incrementTiers: useFlatIncrement ? [] : DEFAULT_AUCTION_RULES.incrementTiers,
      maxBidCap,
      allowTeamRepBidding: auctionIdx % 7 !== 0,
      allowRtm: auctionIdx % 3 === 0,
      orderMode: orderModes[auctionIdx % orderModes.length],
      enforceMinSquadReserve: auctionIdx % 9 !== 0,
    };

    const teams: AuctionTeamState[] = Array.from({ length: numTeams }, (_, tIdx) => ({
      id: `a${auctionIdx}_t${tIdx}`,
      name: `Team ${tIdx + 1}`,
      shortCode: `T${tIdx + 1}`,
      initialBudget: budget,
      remainingPurse: budget,
      totalSpent: 0,
      minSquadSize: minSquad,
      maxSquadSize: maxSquad,
      maxOverseas,
      rtmRemaining: rules.allowRtm ? 1 : 0,
      squadCount: 0,
      overseasCount: 0,
      categoryCounts: {},
      categoryLimits: {
        Marquee: { max: 3 },
      },
    }));

    const poolSize = numTeams * minSquad + 4;
    const pool: AuctionPlayerRegistration[] = Array.from({ length: poolSize }, (_, pIdx) => {
      const isMarquee = pIdx < numTeams;
      const basePrice = isMarquee ? 5_000_000 : pIdx % 2 === 0 ? 2_000_000 : 1_000_000;
      return {
        registrationId: `a${auctionIdx}_r${pIdx}`,
        playerId: `a${auctionIdx}_p${pIdx}`,
        fullName: `Player ${pIdx + 1}`,
        primaryRole:
          pIdx % 4 === 0
            ? 'wicketkeeper'
            : pIdx % 3 === 0
            ? 'all_rounder'
            : pIdx % 2 === 0
            ? 'bowler'
            : 'batsman',
        isWicketkeeper: pIdx % 4 === 0,
        origin: pIdx % 3 === 0 ? 'overseas' : 'domestic',
        categoryName: isMarquee ? 'Marquee' : pIdx % 2 === 0 ? 'Category A' : 'Uncapped',
        categorySortOrder: isMarquee ? 1 : pIdx % 2 === 0 ? 2 : 3,
        basePrice,
        status: 'upcoming',
        manualOrderIndex: poolSize - pIdx,
      };
    });

    const soldPlayerIds = new Set<string>();
    const minPoolBasePrice = 1_000_000;

    const runRound = (roundQueue: AuctionPlayerRegistration[], isReauction: boolean) => {
      for (const reg of roundQueue) {
        reg.status = isReauction ? 'reopened' : 'in_auction';
        totalPlayersAuctioned++;

        const nowMs = 1_000_000;
        const session: AuctionSessionSnapshot = {
          sessionId: `sess_${auctionIdx}`,
          status: 'live',
          currentPlayer: reg,
          currentBidAmount: 0,
          currentHighestTeamId: null,
          previousBidAmount: null,
          bidCount: 0,
          timerExpiresAtMs: nowMs + 20_000,
          nowMs,
        };

        const roundsOfBidding = 1 + Math.floor(rand() * 8);
        for (let b = 0; b < roundsOfBidding; b++) {
          const team = teams[Math.floor(rand() * numTeams)];
          const { requiredMinBid } = getMinimumNextBid(
            session.currentBidAmount,
            reg.basePrice,
            session.bidCount,
            rules
          );

          // Periodically inject adversarial invalid bids (too low, expired clock, self-outbid)
          const adversarialRoll = rand();
          const proposedAmount =
            adversarialRoll < 0.05 ? Math.max(0, requiredMinBid - 100_000) : requiredMinBid;
          const testNowMs = adversarialRoll > 0.96 ? nowMs + 25_000 : nowMs;
          const source = rules.allowTeamRepBidding ? 'team_rep' : 'auctioneer';

          const check = validateBid({
            session: { ...session, nowMs: testNowMs },
            team,
            rules,
            proposedAmount,
            source,
            minPoolBasePrice,
          });
          totalBidsAttempted++;

          if (check.valid) {
            totalBidsAccepted++;
            session.previousBidAmount = session.bidCount > 0 ? session.currentBidAmount : null;
            session.currentBidAmount = proposedAmount;
            session.currentHighestTeamId = team.id;
            session.bidCount += 1;
          } else {
            totalBidsRejected++;
          }
        }

        if (session.bidCount > 0 && session.currentHighestTeamId) {
          let winner = teams.find((t) => t.id === session.currentHighestTeamId)!;

          // Optional RTM match by another eligible team
          if (rules.allowRtm && rand() < 0.1) {
            const rtmCandidate = teams.find(
              (t) =>
                t.id !== winner.id &&
                t.rtmRemaining > 0 &&
                t.remainingPurse >= session.currentBidAmount &&
                t.squadCount < t.maxSquadSize &&
                (reg.origin !== 'overseas' || t.overseasCount < t.maxOverseas) &&
                (!rules.enforceMinSquadReserve ||
                  session.currentBidAmount <=
                    calculateMaxSafeBid(t, minPoolBasePrice, true, rules.maxBidCap))
            );
            if (rtmCandidate) {
              winner = rtmCandidate;
              winner.rtmRemaining -= 1;
              totalRtmUsed++;
            }
          }

          assert.ok(!soldPlayerIds.has(reg.playerId), `Duplicate sale detected for ${reg.playerId}`);
          soldPlayerIds.add(reg.playerId);

          winner.remainingPurse -= session.currentBidAmount;
          winner.totalSpent += session.currentBidAmount;
          winner.squadCount += 1;
          if (reg.origin === 'overseas') winner.overseasCount += 1;
          winner.categoryCounts[reg.categoryName] = (winner.categoryCounts[reg.categoryName] || 0) + 1;
          reg.status = 'sold';

          assert.ok(winner.remainingPurse >= 0, 'Negative purse invariant violation');
          assert.ok(winner.squadCount <= winner.maxSquadSize, 'Max squad invariant violation');
          assert.ok(winner.overseasCount <= winner.maxOverseas, 'Max overseas invariant violation');
          if (maxBidCap !== null) {
            assert.ok(session.currentBidAmount <= maxBidCap, 'Max bid cap invariant violation');
          }

          totalSold++;
          if (isReauction) totalReopenedSold++;
        } else {
          reg.status = 'unsold';
          totalUnsold++;
        }
      }
    };

    const round1Queue = buildAuctionQueue(pool, rules.orderMode, auctionIdx + 1);
    runRound(round1Queue, false);

    // Run Unsold Round for 25% of auctions
    if (auctionIdx % 4 === 0) {
      const unsoldQueue = buildUnsoldRoundQueue(pool, 'single_reauction', auctionIdx + 99);
      runRound(unsoldQueue, true);
    }

    // Verify end-of-auction purse & formatting invariants for every team
    for (const team of teams) {
      const summary = computeTeamPurseSummary(
        team,
        minPoolBasePrice,
        rules.enforceMinSquadReserve,
        rules.maxBidCap
      );
      assert.equal(summary.remainingPurse + summary.totalSpent, summary.initialBudget);
      const formatted = formatAuctionCurrency(summary.remainingPurse, rules.currency);
      assert.ok(formatted.length > 0);
    }
  }

  const elapsedMs = Date.now() - startTime;
  console.log(
    JSON.stringify(
      {
        status: 'PASSED',
        auctionsSimulated: TOTAL_AUCTIONS,
        totalPlayersAuctioned,
        totalBidsAttempted,
        totalBidsAccepted,
        totalBidsRejected,
        totalSold,
        totalUnsold,
        totalReopenedSold,
        totalRtmUsed,
        durationMs: elapsedMs,
      },
      null,
      2
    )
  );
}

runTenThousandMockAuctions();
