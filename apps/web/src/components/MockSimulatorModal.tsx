'use client';

import React, { useState } from 'react';
import {
  buildAuctionQueue,
  validateBid,
  getMinimumNextBid,
  formatAuctionCurrency,
  type AuctionConfigRules,
  type AuctionTeamState,
  type AuctionPlayerRegistration,
  type CurrencyConfig,
} from '@auction/engine';
import type { TeamRow, RegistrationWithPlayer, PlayerCategoryRow } from '@/lib/auction-api';

interface MockSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  teams: TeamRow[];
  registrations: RegistrationWithPlayer[];
  categories: PlayerCategoryRow[];
  rules: AuctionConfigRules;
  currency: CurrencyConfig;
}

interface SimResult {
  soldCount: number;
  unsoldCount: number;
  totalSpent: number;
  highestSale: { player: string; team: string; price: number } | null;
  teamSummaries: {
    name: string;
    shortCode: string;
    squadCount: number;
    overseasCount: number;
    spent: number;
    remaining: number;
    meetsMin: boolean;
  }[];
  warnings: string[];
}

export function MockSimulatorModal({
  isOpen,
  onClose,
  teams,
  registrations,
  categories,
  rules,
  currency,
}: MockSimulatorModalProps) {
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [aggressiveness, setAggressiveness] = useState<'balanced' | 'aggressive'>('balanced');

  if (!isOpen) return null;

  const runDrySimulation = () => {
    const warnings: string[] = [];
    if (teams.length < 2) warnings.push('Add at least 2 teams for competitive bidding simulation.');
    if (registrations.length === 0) warnings.push('Upload or add players to simulate a draft.');

    const catSort = new Map(categories.map((c) => [c.name, c.sort_order]));
    const simTeams: AuctionTeamState[] = teams.map((t) => ({
      id: t.id,
      name: t.name,
      shortCode: t.short_code,
      initialBudget: Number(t.initial_budget),
      remainingPurse: Number(t.initial_budget),
      totalSpent: 0,
      minSquadSize: t.min_squad_size,
      maxSquadSize: t.max_squad_size,
      maxOverseas: t.max_overseas,
      rtmRemaining: t.rtm_remaining,
      squadCount: 0,
      overseasCount: 0,
      categoryCounts: {},
      categoryLimits: t.category_limits || {},
    }));

    const pool: AuctionPlayerRegistration[] = registrations.map((r) => ({
      registrationId: r.id,
      playerId: r.player_id,
      fullName: r.player.full_name,
      primaryRole: r.player.primary_role,
      isWicketkeeper: r.player.is_wicketkeeper,
      origin: r.player.player_origin,
      categoryName: r.category_name,
      categorySortOrder: catSort.get(r.category_name) ?? 99,
      basePrice: Number(r.base_price),
      status: 'upcoming',
      manualOrderIndex: r.manual_order_index ?? undefined,
    }));

    const queue = buildAuctionQueue(pool, rules.orderMode, Date.now());
    const minBase = pool.length ? Math.min(...pool.map((p) => p.basePrice)) : rules.defaultBasePrice;
    const maxRoundsPerLot = aggressiveness === 'aggressive' ? 14 : 6;

    let soldCount = 0;
    let unsoldCount = 0;
    let highestSale: SimResult['highestSale'] = null;

    for (let i = 0; i < queue.length; i++) {
      const reg = { ...queue[i], status: 'in_auction' as const };
      const snap = {
        sessionId: 'sim',
        status: 'live' as const,
        currentPlayer: reg,
        currentBidAmount: 0,
        currentHighestTeamId: null as string | null,
        previousBidAmount: null,
        bidCount: 0,
        timerExpiresAtMs: 9999999999,
        nowMs: 1000,
      };

      const turns = 1 + ((i * 7 + reg.fullName.length) % maxRoundsPerLot);
      for (let b = 0; b < turns; b++) {
        const t = simTeams[(i + b) % Math.max(1, simTeams.length)];
        if (!t) break;
        const { requiredMinBid } = getMinimumNextBid(
          snap.currentBidAmount,
          reg.basePrice,
          snap.bidCount,
          rules
        );
        const res = validateBid({
          session: snap,
          team: t,
          rules,
          proposedAmount: requiredMinBid,
          source: 'team_rep',
          minPoolBasePrice: minBase,
          bypassTimerCheck: true,
        });
        if (res.valid) {
          snap.currentBidAmount = requiredMinBid;
          snap.currentHighestTeamId = t.id;
          snap.bidCount += 1;
        }
      }

      if (snap.bidCount > 0 && snap.currentHighestTeamId) {
        const winner = simTeams.find((t) => t.id === snap.currentHighestTeamId)!;
        winner.remainingPurse -= snap.currentBidAmount;
        winner.totalSpent += snap.currentBidAmount;
        winner.squadCount += 1;
        if (reg.origin === 'overseas') winner.overseasCount += 1;
        winner.categoryCounts[reg.categoryName] = (winner.categoryCounts[reg.categoryName] || 0) + 1;
        soldCount++;
        if (!highestSale || snap.currentBidAmount > highestSale.price) {
          highestSale = { player: reg.fullName, team: winner.shortCode, price: snap.currentBidAmount };
        }
      } else {
        unsoldCount++;
      }
    }

    for (const st of simTeams) {
      if (st.squadCount < st.minSquadSize) {
        warnings.push(
          `${st.name} finished with ${st.squadCount}/${st.minSquadSize} minimum players (consider adding more players or adjusting budgets).`
        );
      }
    }

    setSimResult({
      soldCount,
      unsoldCount,
      totalSpent: simTeams.reduce((a, b) => a + b.totalSpent, 0),
      highestSale,
      teamSummaries: simTeams.map((t) => ({
        name: t.name,
        shortCode: t.shortCode,
        squadCount: t.squadCount,
        overseasCount: t.overseasCount,
        spent: t.totalSpent,
        remaining: t.remainingPurse,
        meetsMin: t.squadCount >= t.minSquadSize,
      })),
      warnings,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75">
      <div className="bg-[#FEF08A] dark:bg-slate-900 border-t-3 sm:border-3 border-black rounded-t-3xl sm:rounded-3xl w-full max-w-2xl p-5 shadow-[8px_8px_0px_#000] space-y-4 text-slate-950 dark:text-white max-h-[90dvh] overflow-y-auto safe-bottom">
        <div className="flex items-center justify-between border-b-2 border-black pb-2.5">
          <div>
            <h3 className="font-comic text-xl uppercase">AI MOCK DRAFT & RULE STRESS SIMULATOR</h3>
            <p className="font-bebas text-xs text-slate-700 dark:text-slate-300">
              DRY-RUN YOUR REAL TEAMS, PURSES, AND UPLOADED PLAYER POOL BEFORE AUCTION DAY
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border-2 border-black font-comic"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2 text-xs font-comic">
            <button
              type="button"
              onClick={() => setAggressiveness('balanced')}
              className={`px-3 py-1.5 rounded-xl border-2 border-black ${
                aggressiveness === 'balanced' ? 'bg-[#0284c7] text-white' : 'bg-white text-slate-950'
              }`}
            >
              BALANCED BIDDING
            </button>
            <button
              type="button"
              onClick={() => setAggressiveness('aggressive')}
              className={`px-3 py-1.5 rounded-xl border-2 border-black ${
                aggressiveness === 'aggressive' ? 'bg-[#0284c7] text-white' : 'bg-white text-slate-950'
              }`}
            >
              AGGRESSIVE WAR
            </button>
          </div>

          <button
            type="button"
            onClick={runDrySimulation}
            className="comic-button px-5 py-2 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-xs uppercase"
          >
            ▶ RUN DRY SIMULATION ({registrations.length} PLAYERS)
          </button>
        </div>

        {simResult && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black">
                <span className="block font-bebas text-[11px] text-slate-500">SOLD / UNSOLD</span>
                <span className="font-comic text-lg">
                  {simResult.soldCount} / {simResult.unsoldCount}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black">
                <span className="block font-bebas text-[11px] text-slate-500">TOTAL SPENT</span>
                <span className="font-mono font-black text-base">
                  {formatAuctionCurrency(simResult.totalSpent, currency)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black">
                <span className="block font-bebas text-[11px] text-slate-500">TOP BUY</span>
                <span className="font-comic text-xs truncate block">
                  {simResult.highestSale
                    ? `${simResult.highestSale.player} (${formatAuctionCurrency(simResult.highestSale.price, currency)})`
                    : '—'}
                </span>
              </div>
            </div>

            {simResult.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-300 border-2 border-black text-slate-950 text-xs font-bold space-y-1">
                {simResult.warnings.map((w, i) => (
                  <p key={i}>⚠ {w}</p>
                ))}
              </div>
            )}

            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {simResult.teamSummaries.map((ts) => (
                <div
                  key={ts.shortCode}
                  className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-comic text-sm">{ts.name}</span>
                    <span className="block font-bebas text-[11px] text-slate-600 dark:text-slate-400">
                      SQUAD: {ts.squadCount} • OS: {ts.overseasCount} • {ts.meetsMin ? 'MIN OK' : 'UNDER MIN'}
                    </span>
                  </div>
                  <div className="text-right font-mono font-bold">
                    <span className="block text-emerald-600 dark:text-emerald-400">
                      Left: {formatAuctionCurrency(ts.remaining, currency)}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Spent: {formatAuctionCurrency(ts.spent, currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
