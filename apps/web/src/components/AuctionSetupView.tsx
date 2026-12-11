'use client';

import React, { useState, useEffect } from 'react';
import {
  saveOrCreateAuctionConfig,
  applyDefaultPurseToTeams,
  ensureWorkspaceInitialized,
  fetchAuctionConfig,
  createAuctionSessionWithQueue,
  type OrganisationRow,
  type AuctionConfigRow,
  type AuctionSessionRow,
  type PlayerCategoryRow,
  type RegistrationWithPlayer,
} from '@/lib/auction-api';
import {
  parsePlayersSpreadsheet,
  commitParsedPlayersBatch,
  type ParsedSpreadsheetPlayer,
} from '@/lib/spreadsheet-import';
import {
  formatAuctionCurrency,
  DEFAULT_AUCTION_RULES,
  type AuctionOrderMode,
  type CurrencyConfig,
  type IncrementTier,
} from '@auction/engine';
import { ComicIcon } from './ComicIcons';
import { MockSimulatorModal } from './MockSimulatorModal';
import { ExcelFormatModal } from './ExcelFormatModal';
import { CategoryManager } from './CategoryManager';
import type { TeamRow } from '@/lib/auction-api';

interface AuctionSetupViewProps {
  activeOrg: OrganisationRow | null;
  tournamentId: string;
  config: AuctionConfigRow | null;
  sessions: AuctionSessionRow[];
  teams: TeamRow[];
  categories: PlayerCategoryRow[];
  registrations: RegistrationWithPlayer[];
  userEmail: string | null;
  onOpenAuth: () => void;
  onWorkspaceCreated?: (orgId: string, tournamentId: string) => void;
  onSelectSessionAndLaunch: (sessionId: string) => void;
  onRefresh: (overrideOrgId?: string, overrideTrnId?: string, overrideSessionId?: string) => Promise<void>;
}

const DEFAULT_TIERS: IncrementTier[] = [
  { upToAmount: 10000000, increment: 500000 },
  { upToAmount: 50000000, increment: 1000000 },
  { upToAmount: null, increment: 2500000 },
];

export function AuctionSetupView({
  activeOrg,
  tournamentId,
  config,
  sessions,
  teams,
  categories,
  registrations,
  userEmail,
  onOpenAuth,
  onWorkspaceCreated,
  onSelectSessionAndLaunch,
  onRefresh,
}: AuctionSetupViewProps) {
  const [auctionName, setAuctionName] = useState('Main Player Auction');
  const [format, setFormat] = useState<'traditional' | 'auctioneer_led' | 'team_rep_live' | 'mock'>('traditional');
  const [currencyCode, setCurrencyCode] = useState('INR');
  const [currencySymbol, setCurrencySymbol] = useState('₹');
  const [currencyNotation, setCurrencyNotation] = useState<'indian_cr_lakh' | 'compact' | 'standard'>('indian_cr_lakh');

  // Total Purse & Increment Per Bid Settings
  const [defaultTeamPurse, setDefaultTeamPurse] = useState('100000000'); // 10 Cr
  const [applyPurseToExisting, setApplyPurseToExisting] = useState(false);
  const [incrementMode, setIncrementMode] = useState<'flat' | 'tiered'>('tiered');
  const [minBidIncrement, setMinBidIncrement] = useState('500000'); // 5 L
  const [incrementTiers, setIncrementTiers] = useState<IncrementTier[]>(DEFAULT_TIERS);

  const [maxBidCap, setMaxBidCap] = useState('');
  const [timerSeconds, setTimerSeconds] = useState('20');
  const [resetOnBidSeconds, setResetOnBidSeconds] = useState('15');
  const [allowTeamRepBidding, setAllowTeamRepBidding] = useState(true);
  const [allowRtm, setAllowRtm] = useState(true);
  const [enforceMinSquadReserve, setEnforceMinSquadReserve] = useState(true);
  const [unsoldPolicy, setUnsoldPolicy] = useState<'single_reauction' | 'unlimited_reauction' | 'no_reauction'>('single_reauction');
  const [orderMode, setOrderMode] = useState<AuctionOrderMode>('category_wise');

  // Quick Bootstrap Workspace when user hasn't created an Org/Tournament yet
  const [quickOrgName, setQuickOrgName] = useState('My Cricket League');
  const [quickTournamentName, setQuickTournamentName] = useState('Season 1 Premier Cup');

  // Excel Bulk Player Upload directly in Setup
  const [parsedPreview, setParsedPreview] = useState<ParsedSpreadsheetPlayer[]>([]);
  const [importingExcel, setImportingExcel] = useState(false);

  const [sessionTitle, setSessionTitle] = useState('Season Auction Session 1');
  const [isMockSession, setIsMockSession] = useState(false);
  const [simModalOpen, setSimModalOpen] = useState(false);
  const [excelModalOpen, setExcelModalOpen] = useState(false);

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
    setDefaultTeamPurse(String(config.default_team_purse ?? 100000000));
    setIncrementMode(config.increment_mode || 'tiered');
    setMinBidIncrement(String(config.min_bid_increment));
    setIncrementTiers(
      Array.isArray(config.increment_tiers) && config.increment_tiers.length > 0
        ? config.increment_tiers
        : DEFAULT_TIERS
    );
    setMaxBidCap(config.max_bid_cap ? String(config.max_bid_cap) : '');
    setTimerSeconds(String(config.timer_seconds));
    setResetOnBidSeconds(String(config.reset_on_bid_seconds));
    setAllowTeamRepBidding(config.allow_team_rep_bidding);
    setAllowRtm(config.allow_rtm);
    setEnforceMinSquadReserve(config.enforce_min_squad_reserve);
    setUnsoldPolicy(config.unsold_round_policy);
    setOrderMode(config.order_mode);
  }, [config]);

  const currencyPreview: CurrencyConfig = {
    code: (currencyCode as CurrencyConfig['code']) || 'INR',
    symbol: currencySymbol || '₹',
    notation: currencyNotation,
  };

  const ensureOrgAndTournament = async (): Promise<{ orgId: string; trnId: string }> => {
    const { orgId, trnId } = await ensureWorkspaceInitialized({
      activeOrgId: activeOrg?.id,
      tournamentId,
      orgName: quickOrgName,
      tournamentName: quickTournamentName,
    });

    if (orgId !== activeOrg?.id || trnId !== tournamentId) {
      onWorkspaceCreated?.(orgId, trnId);
    }

    return { orgId, trnId };
  };

  const persistAuctionRules = async () => {
    const { orgId, trnId } = await ensureOrgAndTournament();

    const cleanedTiers = incrementTiers
      .map((t) => ({
        upToAmount: t.upToAmount !== null && t.upToAmount > 0 ? Number(t.upToAmount) : null,
        increment: Math.max(1, Number(t.increment) || 500000),
      }))
      .sort((a, b) => {
        if (a.upToAmount === null) return 1;
        if (b.upToAmount === null) return -1;
        return a.upToAmount - b.upToAmount;
      });

    const purseVal = Math.max(0, Number(defaultTeamPurse) || 100000000);
    const flatIncVal = Math.max(1, Number(minBidIncrement) || 500000);

    const existingCfg = config?.id ? config : await fetchAuctionConfig(trnId);
    const targetConfigId = existingCfg?.id || null;

    const savedConfig = await saveOrCreateAuctionConfig({
      configId: targetConfigId,
      orgId,
      tournamentId: trnId,
      payload: {
        auction_name: auctionName.trim() || 'Main Player Auction',
        format,
        currency_code: currencyCode,
        currency_symbol: currencySymbol,
        currency_notation: currencyNotation,
        default_team_purse: purseVal,
        increment_mode: incrementMode,
        min_bid_increment: flatIncVal,
        increment_tiers: cleanedTiers.length > 0 ? cleanedTiers : DEFAULT_TIERS,
        max_bid_cap: maxBidCap ? Number(maxBidCap) : null,
        timer_seconds: Math.max(5, Math.min(300, Number(timerSeconds) || 20)),
        reset_on_bid_seconds: Math.max(3, Math.min(120, Number(resetOnBidSeconds) || 15)),
        allow_team_rep_bidding: allowTeamRepBidding,
        allow_rtm: allowRtm,
        enforce_min_squad_reserve: enforceMinSquadReserve,
        unsold_round_policy: unsoldPolicy,
        order_mode: orderMode,
      },
    });

    let appliedTeamsCount = 0;
    if (applyPurseToExisting) {
      const res = await applyDefaultPurseToTeams(trnId, purseVal);
      appliedTeamsCount = res.updatedCount;
    }

    return {
      orgId,
      trnId,
      savedConfig,
      summary: `Auction rules saved! Total Purse: ${formatAuctionCurrency(purseVal, currencyPreview)} (${
        incrementMode === 'flat'
          ? `Flat +${formatAuctionCurrency(flatIncVal, currencyPreview)}/bid`
          : `${cleanedTiers.length} increment tiers`
      })${appliedTeamsCount > 0 ? ` • Updated ${appliedTeamsCount} existing teams.` : ''}`,
    };
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userEmail) {
      setError('Please sign in first to save auction rules to your cloud workspace.');
      onOpenAuth();
      return;
    }

    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const { orgId, trnId, summary } = await persistAuctionRules();
      await onRefresh(orgId, trnId);
      setStatusMsg(summary);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save auction rules');
    } finally {
      setSaving(false);
    }
  };

  const handleExcelSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setStatusMsg(null);
    try {
      const parsed = await parsePlayersSpreadsheet(
        file,
        registrations,
        categories,
        Number(config?.default_base_price || 2000000)
      );
      if (parsed.length === 0) {
        setError('No player rows found. Ensure your Excel/CSV has a "Player Name" or "Name" column.');
      } else {
        setParsedPreview(parsed);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to parse Excel/CSV file');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!userEmail) {
      setError('Please sign in first to import players.');
      onOpenAuth();
      return;
    }
    if (parsedPreview.length === 0) return;
    setImportingExcel(true);
    setError(null);
    setStatusMsg(null);
    try {
      const { orgId, trnId } = await ensureOrgAndTournament();
      const result = await commitParsedPlayersBatch({
        orgId,
        tournamentId: trnId,
        parsedPlayers: parsedPreview,
        existingCategories: categories,
      });
      setParsedPreview([]);
      await onRefresh();
      setStatusMsg(
        `Excel import complete: ${result.importedCount} players added${
          result.skippedDuplicates > 0 ? `, ${result.skippedDuplicates} duplicates skipped` : ''
        }${
          result.createdCategories.length > 0
            ? `, created categories: ${result.createdCategories.join(', ')}`
            : ''
        }.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to import Excel players');
    } finally {
      setImportingExcel(false);
    }
  };

  const handleCreateSession = async () => {
    if (!userEmail) {
      setError('Please sign in first to start an auction session.');
      onOpenAuth();
      return;
    }
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const { orgId, trnId, savedConfig } = await persistAuctionRules();
      const created = await createAuctionSessionWithQueue({
        org_id: orgId,
        tournament_id: trnId,
        config: savedConfig,
        title: sessionTitle.trim() || 'Main Auction Session',
        is_mock: isMockSession || format === 'mock',
        registrations,
        categories,
      });
      await onRefresh(orgId, trnId, created.id);
      onSelectSessionAndLaunch(created.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to start auction session');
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
            <h2 className="font-comic text-2xl uppercase">AUCTION RULES ENGINE, PURSE & BULK SETUP</h2>
            <p className="font-bebas text-sm text-slate-800">
              TOTAL PURSE • INCREMENT PER BID • TIMERS • EXCEL PLAYER IMPORT • QUEUE LAUNCH
            </p>
          </div>
        </div>
      </div>

      {!userEmail && (
        <div className="p-4 rounded-2xl bg-[#FEF08A] border-3 border-black text-slate-950 flex flex-wrap items-center justify-between gap-3 shadow-[4px_4px_0px_#000]">
          <p className="font-bold text-xs">
            Sign in to save auction rules, upload your player Excel sheet, and launch live sessions.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="comic-button px-4 py-2 rounded-xl bg-[#0284c7] text-white font-comic text-xs"
          >
            SIGN IN NOW
          </button>
        </div>
      )}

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

          {userEmail && (!activeOrg || !tournamentId) && (
            <div className="p-3 rounded-2xl bg-cyan-100 dark:bg-slate-800 border-2 border-black space-y-2">
              <p className="font-comic text-xs uppercase text-slate-950 dark:text-cyan-300">
                QUICK WORKSPACE BOOTSTRAP (WILL AUTO-CREATE ON SAVE)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {!activeOrg && (
                  <input
                    type="text"
                    value={quickOrgName}
                    onChange={(e) => setQuickOrgName(e.target.value)}
                    placeholder="Organisation Name"
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border-2 border-black text-xs font-bold"
                  />
                )}
                {!tournamentId && (
                  <input
                    type="text"
                    value={quickTournamentName}
                    onChange={(e) => setQuickTournamentName(e.target.value)}
                    placeholder="Tournament Name"
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border-2 border-black text-xs font-bold"
                  />
                )}
              </div>
            </div>
          )}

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

          {/* Total Purse & Currency */}
          <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-slate-800 border-2 border-black space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-comic text-[11px] uppercase mb-1">
                  Total Purse Per Team ({currencySymbol})
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={defaultTeamPurse}
                  onChange={(e) => setDefaultTeamPurse(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border-2 border-black text-xs font-mono font-bold"
                />
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  Formatted Purse: {formatAuctionCurrency(Number(defaultTeamPurse) || 0, currencyPreview)}
                </span>
              </div>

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
                  className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border-2 border-black text-xs font-bold"
                >
                  <option value="INR">INR (₹ Cr/L)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="PTS">Points</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={applyPurseToExisting}
                onChange={(e) => setApplyPurseToExisting(e.target.checked)}
              />
              <span>Update Total Purse for all existing teams in this tournament on Save</span>
            </label>
          </div>

          {/* Increment Per Bid Configuration */}
          <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-slate-800 border-2 border-black space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-comic text-xs uppercase">INCREMENT PER BID RULE</span>
              <div className="flex bg-slate-200 dark:bg-slate-900 border-2 border-black rounded-xl p-0.5 text-[11px] font-comic">
                <button
                  type="button"
                  onClick={() => setIncrementMode('flat')}
                  className={`px-2.5 py-1 rounded-lg ${
                    incrementMode === 'flat' ? 'bg-[#0284c7] text-white' : 'text-slate-800 dark:text-slate-300'
                  }`}
                >
                  FLAT INCREMENT
                </button>
                <button
                  type="button"
                  onClick={() => setIncrementMode('tiered')}
                  className={`px-2.5 py-1 rounded-lg ${
                    incrementMode === 'tiered' ? 'bg-[#0284c7] text-white' : 'text-slate-800 dark:text-slate-300'
                  }`}
                >
                  TIERED SLABS
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bebas text-[11px] uppercase mb-1">
                  {incrementMode === 'flat' ? 'Increment Per Bid' : 'Fallback Increment'} ({currencySymbol})
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={minBidIncrement}
                  onChange={(e) => setMinBidIncrement(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border-2 border-black text-xs font-mono font-bold"
                />
                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                  +{formatAuctionCurrency(Number(minBidIncrement) || 0, currencyPreview)} per bid
                </span>
              </div>
              <div>
                <label className="block font-bebas text-[11px] uppercase mb-1">Max Bid Cap (Optional)</label>
                <input
                  type="number"
                  placeholder="Unlimited"
                  value={maxBidCap}
                  onChange={(e) => setMaxBidCap(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border-2 border-black text-xs font-mono font-bold"
                />
              </div>
            </div>

            {incrementMode === 'tiered' && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="font-bebas text-xs uppercase text-slate-700 dark:text-slate-300">
                    Tiered Bid Slabs (leave &quot;Up To&quot; empty for top unlimited slab)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setIncrementTiers((prev) => [...prev, { upToAmount: null, increment: 1000000 }])
                    }
                    className="comic-button px-2 py-0.5 rounded-lg bg-[#4ade80] text-slate-950 font-comic text-[10px]"
                  >
                    + ADD SLAB
                  </button>
                </div>
                {incrementTiers.map((tier, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="number"
                      placeholder="No upper limit"
                      value={tier.upToAmount ?? ''}
                      onChange={(e) => {
                        const val = e.target.value === '' ? null : Number(e.target.value);
                        setIncrementTiers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, upToAmount: val } : row))
                        );
                      }}
                      className="col-span-5 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border-2 border-black text-xs font-mono"
                    />
                    <input
                      type="number"
                      min={1}
                      value={tier.increment}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 1);
                        setIncrementTiers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, increment: val } : row))
                        );
                      }}
                      className="col-span-5 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border-2 border-black text-xs font-mono"
                    />
                    <button
                      type="button"
                      disabled={incrementTiers.length <= 1}
                      onClick={() => setIncrementTiers((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-2 py-1.5 rounded-lg bg-rose-500 text-white border border-black font-comic text-[10px]"
                    >
                      DEL
                    </button>
                  </div>
                ))}
              </div>
            )}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="submit"
              disabled={saving}
              className="comic-button w-full py-2.5 rounded-xl bg-[#0284c7] hover:bg-sky-500 text-white font-comic text-sm uppercase"
            >
              {saving ? 'SAVING...' : 'SAVE AUCTION RULES'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleCreateSession}
              className="comic-button w-full py-2.5 rounded-xl bg-[#4ade80] hover:bg-emerald-300 text-slate-950 font-comic text-sm uppercase"
            >
              {saving ? 'STARTING...' : 'SAVE & START AUCTION →'}
            </button>
          </div>
        </form>

        {/* Right Column: Categories + Excel Player Upload + Session Launch */}
        <div className="lg:col-span-5 space-y-4">
          <CategoryManager
            tournamentId={tournamentId}
            categories={categories}
            currency={currencyPreview}
            userEmail={userEmail}
            onEnsureTournament={ensureOrgAndTournament}
            onRefresh={() => onRefresh()}
            compact
          />

          {/* Excel / CSV Player Upload Panel */}
          <div className="comic-card-cyan bg-[#67e8f9] dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
            <div className="flex items-center justify-between border-b-2 border-black dark:border-slate-700 pb-2">
              <h3 className="font-comic text-lg uppercase">UPLOAD EXCEL PLAYER SHEET</h3>
              <button
                type="button"
                onClick={() => setExcelModalOpen(true)}
                className="comic-button px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 text-slate-950 font-comic text-[10px]"
              >
                XL FORMAT / SHARE
              </button>
            </div>

            <p className="text-xs font-bold text-slate-800 dark:text-slate-300">
              Upload `.xlsx`, `.xls`, or `.csv` containing columns like{' '}
              <span className="font-mono">Player Name, Role, Category, Base Price, Nationality, Batting Style, Bowling Style</span>.
            </p>

            <label className="comic-button flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#FEF08A] hover:bg-yellow-200 text-slate-950 font-comic text-xs cursor-pointer">
              <ComicIcon name="upload" size={16} />
              <span>CHOOSE EXCEL / CSV FILE</span>
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleExcelSelect} />
            </label>

            {parsedPreview.length > 0 && (
              <div className="p-3 rounded-2xl bg-white dark:bg-slate-800 border-2 border-black space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>
                    Ready: {parsedPreview.filter((p) => !p.duplicate).length} new,{' '}
                    {parsedPreview.filter((p) => p.duplicate).length} duplicates
                  </span>
                  <button
                    type="button"
                    onClick={() => setParsedPreview([])}
                    className="text-rose-600 font-comic text-[11px]"
                  >
                    CLEAR
                  </button>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 text-[11px]">
                  {parsedPreview.slice(0, 25).map((p, idx) => (
                    <div
                      key={idx}
                      className={`px-2 py-1 rounded border flex items-center justify-between ${
                        p.duplicate
                          ? 'bg-rose-50 border-rose-300 text-rose-700 line-through'
                          : 'bg-slate-50 dark:bg-slate-900 border-black/20'
                      }`}
                    >
                      <span className="font-bold truncate">
                        {p.full_name} ({p.primary_role})
                      </span>
                      <span className="font-mono shrink-0">
                        {p.category_name} • {formatAuctionCurrency(p.base_price, currencyPreview)}
                      </span>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={importingExcel}
                  onClick={handleConfirmExcelImport}
                  className="comic-button w-full py-2 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-xs uppercase"
                >
                  {importingExcel
                    ? 'IMPORTING PLAYERS...'
                    : `IMPORT ${parsedPreview.filter((p) => !p.duplicate).length} PLAYERS NOW`}
                </button>
              </div>
            )}
          </div>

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
              disabled={saving}
              onClick={handleCreateSession}
              className="comic-button w-full py-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-comic text-sm uppercase"
            >
              BUILD QUEUE & OPEN LIVE COCKPIT
            </button>
            <button
              type="button"
              onClick={() => setSimModalOpen(true)}
              className="comic-button w-full py-2.5 rounded-xl bg-[#FEF08A] hover:bg-yellow-200 text-slate-950 font-comic text-xs uppercase"
            >
              RUN AI MOCK DRAFT SIMULATOR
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

      <MockSimulatorModal
        isOpen={simModalOpen}
        onClose={() => setSimModalOpen(false)}
        teams={teams}
        registrations={registrations}
        categories={categories}
        currency={currencyPreview}
        rules={{
          ...DEFAULT_AUCTION_RULES,
          auctionName,
          format,
          currency: currencyPreview,
          defaultTeamPurse: Number(defaultTeamPurse) || 100000000,
          incrementMode,
          minBidIncrement: Number(minBidIncrement) || 500000,
          incrementTiers,
          maxBidCap: maxBidCap ? Number(maxBidCap) : null,
          allowTeamRepBidding,
          allowRtm,
          enforceMinSquadReserve,
          unsoldRoundPolicy: unsoldPolicy,
          orderMode,
        }}
      />
      <ExcelFormatModal
        isOpen={excelModalOpen}
        onClose={() => setExcelModalOpen(false)}
      />
    </div>
  );
}
