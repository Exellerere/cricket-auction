'use client';

import React, { useState, useEffect } from 'react';
import {
  updateAuctionConfig,
  createAuctionSessionWithQueue,
  type OrganisationRow,
  type AuctionConfigRow,
  type AuctionSessionRow,
  type PlayerCategoryRow,
  type RegistrationWithPlayer,
} from '@/lib/auction-api';
import type { AuctionOrderMode } from '@auction/engine';
import { ComicIcon } from './ComicIcons';

interface AuctionSetupViewProps {
  activeOrg: OrganisationRow | null;
  tournamentId: string;
  config: AuctionConfigRow | null;
  sessions: AuctionSessionRow[];
  categories: PlayerCategoryRow[];
  registrations: RegistrationWithPlayer[];
  onSelectSessionAndLaunch: (sessionId: string) => void;
  onRefresh: () => Promise<void>;
}

export function AuctionSetupView({
  activeOrg,
  tournamentId,
  config,
  sessions,
  categories,
  registrations,
  onSelectSessionAndLaunch,
  onRefresh,
}: AuctionSetupViewProps) {
  const [auctionName, setAuctionName] = useState('Main Player Auction');
  const [format, setFormat] = useState<'traditional' | 'auctioneer_led' | 'team_rep_live' | 'mock'>('traditional');
  const [currencyCode, setCurrencyCode] = useState('INR');
  const [currencySymbol, setCurrencySymbol] = useState('₹');
  const [currencyNotation, setCurrencyNotation] = useState<'indian_cr_lakh' | 'compact' | 'standard'>('indian_cr_lakh');
  const [minBidIncrement, setMinBidIncrement] = useState('500000');
  const [maxBidCap, setMaxBidCap] = useState('');
  const [timerSeconds, setTimerSeconds] = useState('20');
  const [resetOnBidSeconds, setResetOnBidSeconds] = useState('15');
  const [allowTeamRepBidding, setAllowTeamRepBidding] = useState(true);
  const [allowRtm, setAllowRtm] = useState(true);
  const [enforceMinSquadReserve, setEnforceMinSquadReserve] = useState(true);
  const [unsoldPolicy, setUnsoldPolicy] = useState<'single_reauction' | 'unlimited_reauction' | 'no_reauction'>('single_reauction');
  const [orderMode, setOrderMode] = useState<AuctionOrderMode>('category_wise');
  const [sessionTitle, setSessionTitle] = useState('Season Auction Session 1');
  const [isMockSession, setIsMockSession] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!config) return;
    setAuctionName(config.auction_name);
    setFormat(config.format);
    setCurrencyCode(config.currency_code);
    setCurrencySymbol(config.currency_symbol);
    setCurrencyNotation(config.currency_notation);
    setMinBidIncrement(String(config.min_bid_increment));
    setMaxBidCap(config.max_bid_cap ? String(config.max_bid_cap) : '');
    setTimerSeconds(String(config.timer_seconds));
    setResetOnBidSeconds(String(config.reset_on_bid_seconds));
    setAllowTeamRepBidding(config.allow_team_rep_bidding);
    setAllowRtm(config.allow_rtm);
    setEnforceMinSquadReserve(config.enforce_min_squad_reserve);
    setUnsoldPolicy(config.unsold_round_policy);
    setOrderMode(config.order_mode);
  }, [config]);

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      await updateAuctionConfig(config.id, {
        auction_name: auctionName,
        format,
        currency_code: currencyCode,
        currency_symbol: currencySymbol,
        currency_notation: currencyNotation,
        min_bid_increment: Math.max(1, Number(minBidIncrement) || 500000),
        max_bid_cap: maxBidCap ? Number(maxBidCap) : null,
        timer_seconds: Math.max(5, Number(timerSeconds) || 20),
        reset_on_bid_seconds: Math.max(3, Number(resetOnBidSeconds) || 15),
        allow_team_rep_bidding: allowTeamRepBidding,
        allow_rtm: allowRtm,
        enforce_min_squad_reserve: enforceMinSquadReserve,
        unsold_round_policy: unsoldPolicy,
        order_mode: orderMode,
      });
      await onRefresh();
      setStatusMsg('Auction rules engine configuration saved!');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save rules');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSession = async () => {
    if (!activeOrg || !tournamentId || !config) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createAuctionSessionWithQueue({
        org_id: activeOrg.id,
        tournament_id: tournamentId,
        config,
        title: sessionTitle,
        is_mock: isMockSession || format === 'mock',
        registrations,
        categories,
      });
      await onRefresh();
      onSelectSessionAndLaunch(created.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create auction session');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="comic-card-orange bg-[#fdba74] comic-halftone-orange p-5 text-slate-950 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-[#FEF08A] border-2 border-black flex items-center justify-center shadow-[3px_3px_0px_#000]">
            <ComicIcon name="setup" size={26} />
          </span>
          <div>
            <h2 className="font-comic text-2xl uppercase">AUCTION RULES ENGINE & QUEUE SETUP</h2>
            <p className="font-bebas text-sm text-slate-800">
              CONFIGURABLE INCREMENTS • TIMERS • RTM • MIN SQUAD RESERVE • MOCK / LIVE SESSIONS
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-500 text-white border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded-2xl bg-[#4ade80] text-slate-950 border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Rules Engine Configuration */}
        <form
          onSubmit={handleSaveRules}
          className="lg:col-span-7 comic-card-yellow bg-[#FEF08A] dark:bg-slate-900 comic-halftone-yellow dark:bg-none p-5 text-slate-950 dark:text-white space-y-4"
        >
          <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
            AUCTION CONFIGURATION ENGINE
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Auction Name</label>
              <input
                type="text"
                required
                value={auctionName}
                onChange={(e) => setAuctionName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Auction Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as typeof format)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="traditional">Traditional Live Auction</option>
                <option value="auctioneer_led">Auctioneer-Controlled Only</option>
                <option value="team_rep_live">Team Representative Live Bidding</option>
                <option value="mock">Practice / Mock Auction</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Currency</label>
              <select
                value={currencyCode}
                onChange={(e) => {
                  const code = e.target.value;
                  setCurrencyCode(code);
                  if (code === 'INR') {
                    setCurrencySymbol('₹');
                    setCurrencyNotation('indian_cr_lakh');
                  } else if (code === 'USD') {
                    setCurrencySymbol('$');
                    setCurrencyNotation('compact');
                  } else if (code === 'GBP') {
                    setCurrencySymbol('£');
                    setCurrencyNotation('compact');
                  } else {
                    setCurrencySymbol('');
                    setCurrencyNotation('standard');
                  }
                }}
                className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="INR">INR (₹ Cr/L)</option>
                <option value="USD">USD ($)</option>
                <option value="GBP">GBP (£)</option>
                <option value="PTS">Points</option>
              </select>
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Fallback Increment</label>
              <input
                type="number"
                value={minBidIncrement}
                onChange={(e) => setMinBidIncrement(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Max Bid Cap (Optional)</label>
              <input
                type="number"
                placeholder="Unlimited"
                value={maxBidCap}
                onChange={(e) => setMaxBidCap(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Timer (Sec)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={timerSeconds}
                onChange={(e) => setTimerSeconds(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Reset on Bid (Sec)</label>
              <input
                type="number"
                min={3}
                max={120}
                value={resetOnBidSeconds}
                onChange={(e) => setResetOnBidSeconds(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Queue Order</label>
              <select
                value={orderMode}
                onChange={(e) => setOrderMode(e.target.value as AuctionOrderMode)}
                className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="category_wise">Category-Wise</option>
                <option value="randomised">Randomised</option>
                <option value="base_price_desc">Base Price High-Low</option>
                <option value="manual">Manual Order</option>
              </select>
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Unsold Policy</label>
              <select
                value={unsoldPolicy}
                onChange={(e) => setUnsoldPolicy(e.target.value as typeof unsoldPolicy)}
                className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="single_reauction">Single Re-Auction</option>
                <option value="unlimited_reauction">Unlimited Re-Auction</option>
                <option value="no_reauction">No Re-Auction</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold">
              <input
                type="checkbox"
                checked={allowTeamRepBidding}
                onChange={(e) => setAllowTeamRepBidding(e.target.checked)}
              />
              <span>Team Rep Bidding</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold">
              <input
                type="checkbox"
                checked={allowRtm}
                onChange={(e) => setAllowRtm(e.target.checked)}
              />
              <span>Right To Match (RTM)</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold">
              <input
                type="checkbox"
                checked={enforceMinSquadReserve}
                onChange={(e) => setEnforceMinSquadReserve(e.target.checked)}
              />
              <span>Min Squad Reserve</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving || !config}
            className="comic-button w-full py-2.5 rounded-xl bg-[#0284c7] hover:bg-sky-500 text-white font-comic text-sm uppercase"
          >
            {saving ? 'SAVING...' : 'SAVE AUCTION RULES'}
          </button>
        </form>

        {/* Create & Launch Session */}
        <div className="lg:col-span-5 space-y-4">
          <div className="comic-card-green bg-[#86efac] dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
            <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
              CREATE & LAUNCH AUCTION SESSION
            </h3>
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Session Title</label>
              <input
                type="text"
                value={sessionTitle}
                onChange={(e) => setSessionTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={isMockSession}
                onChange={(e) => setIsMockSession(e.target.checked)}
              />
              <span>Run as Practice / Mock Auction Session</span>
            </label>
            <p className="font-bebas text-xs text-slate-700 dark:text-slate-300">
              ELIGIBLE UPCOMING/REOPENED PLAYERS IN QUEUE:{' '}
              <strong>{registrations.filter((r) => r.status === 'upcoming' || r.status === 'reopened').length}</strong>
            </p>
            <button
              type="button"
              disabled={saving || !config}
              onClick={handleCreateSession}
              className="comic-button w-full py-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-comic text-sm uppercase"
            >
              BUILD QUEUE & OPEN LIVE COCKPIT
            </button>
          </div>

          <div className="comic-card-blue bg-white dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-2.5">
            <h3 className="font-comic text-base uppercase border-b-2 border-black dark:border-slate-700 pb-2">
              EXISTING SESSIONS ({sessions.length})
            </h3>
            {sessions.length === 0 ? (
              <p className="font-bebas text-xs text-slate-500">NO SESSIONS CREATED YET.</p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border-2 border-black flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-comic text-sm truncate">
                      {s.title} {s.is_mock ? '(MOCK)' : ''}
                    </p>
                    <p className="font-bebas text-xs text-slate-600 dark:text-slate-400 uppercase">
                      STATUS: {s.status} • ROUND {s.round_number}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectSessionAndLaunch(s.id)}
                    className="comic-button px-3 py-1.5 rounded-lg bg-[#FEF08A] text-slate-950 font-comic text-xs shrink-0"
                  >
                    OPEN
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
