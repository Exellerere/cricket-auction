'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  formatAuctionCurrency,
  getMinimumNextBid,
  calculateMaxSafeBid,
  validateBid,
  buildUnsoldRoundQueue,
  type AuctionConfigRules,
  type AuctionTeamState,
  type AuctionPlayerRegistration,
} from '@auction/engine';
import {
  rpcPlaceBid,
  rpcFinalizePlayerSale,
  rpcActivateNextPlayer,
  rpcToggleSessionPause,
  rpcUndoLastBid,
  toEngineRules,
  type AuctionConfigRow,
  type AuctionSessionRow,
  type RegistrationWithPlayer,
  type TeamRow,
} from '@/lib/auction-api';
import { supabase } from '@/lib/supabase';
import { ComicIcon } from './ComicIcons';
import { ShareLedModal } from './ShareLedModal';
import { AcceleratedRoundModal } from './AcceleratedRoundModal';
import { playBidChime, playGavelSold, playUnsoldBuzzer } from '@/lib/audio-effects';

interface BidRow {
  id: string;
  team_id: string;
  amount: number;
  bid_source: string;
  status: string;
  created_at: string;
}

interface SquadCountRow {
  team_id: string;
  is_overseas: boolean;
  category_name: string;
}

interface LiveAuctionCockpitProps {
  tournamentId: string;
  config: AuctionConfigRow | null;
  sessions: AuctionSessionRow[];
  activeSessionId: string;
  teams: TeamRow[];
  registrations: RegistrationWithPlayer[];
  onSelectSession: (id: string) => void;
  onNavigateToSetup?: () => void;
  onRefresh: () => Promise<void>;
}

export function LiveAuctionCockpit({
  tournamentId,
  config,
  sessions,
  activeSessionId,
  teams,
  registrations,
  onSelectSession,
  onNavigateToSetup,
  onRefresh,
}: LiveAuctionCockpitProps) {
  const [session, setSession] = useState<AuctionSessionRow | null>(
    sessions.find((s) => s.id === activeSessionId) || sessions[0] || null
  );
  const [bids, setBids] = useState<BidRow[]>([]);
  const [squadRows, setSquadRows] = useState<SquadCountRow[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>(teams[0]?.id || '');
  const [customBidInput, setCustomBidInput] = useState<string>('');
  const [rtmTeamId, setRtmTeamId] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stampBanner, setStampBanner] = useState<string | null>(null);
  const [shareLedOpen, setShareLedOpen] = useState(false);
  const [accelOpen, setAccelOpen] = useState(false);

  const rules: AuctionConfigRules | null = useMemo(() => (config ? toEngineRules(config) : null), [config]);

  const loadLiveDetails = useCallback(async (sid: string) => {
    if (!sid) return;
    const [{ data: sess }, { data: bidList }, { data: sqList }] = await Promise.all([
      supabase.from('auction_sessions').select('*').eq('id', sid).maybeSingle(),
      supabase
        .from('auction_bids')
        .select('id, team_id, amount, bid_source, status, created_at')
        .eq('session_id', sid)
        .order('created_at', { ascending: false })
        .limit(25),
      supabase
        .from('auction_squads')
        .select('team_id, is_overseas, category_name')
        .eq('tournament_id', tournamentId),
    ]);
    if (sess) setSession(sess as AuctionSessionRow);
    if (bidList) setBids(bidList as BidRow[]);
    if (sqList) setSquadRows(sqList as SquadCountRow[]);
  }, [tournamentId]);

  useEffect(() => {
    const sid = activeSessionId || sessions[0]?.id || '';
    if (!sid) {
      setSession(null);
      return;
    }
    loadLiveDetails(sid);

    const channel = supabase
      .channel(`auction_cockpit_${sid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_sessions', filter: `id=eq.${sid}` },
        () => loadLiveDetails(sid)
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'auction_bids', filter: `session_id=eq.${sid}` },
        () => loadLiveDetails(sid)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_teams', filter: `tournament_id=eq.${tournamentId}` },
        () => {
          onRefresh();
          loadLiveDetails(sid);
        }
      )
      .subscribe();

    const fallbackPoll = setInterval(() => loadLiveDetails(sid), 3500);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(fallbackPoll);
    };
  }, [activeSessionId, sessions, tournamentId, loadLiveDetails, onRefresh]);

  // Smooth countdown clock
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const currentReg = useMemo(
    () => registrations.find((r) => r.id === session?.current_registration_id) || null,
    [registrations, session?.current_registration_id]
  );

  const teamStatsMap = useMemo(() => {
    const map = new Map<string, { squadCount: number; overseasCount: number; catCounts: Record<string, number> }>();
    for (const row of squadRows) {
      const entry = map.get(row.team_id) || { squadCount: 0, overseasCount: 0, catCounts: {} };
      entry.squadCount += 1;
      if (row.is_overseas) entry.overseasCount += 1;
      entry.catCounts[row.category_name] = (entry.catCounts[row.category_name] || 0) + 1;
      map.set(row.team_id, entry);
    }
    return map;
  }, [squadRows]);

  useEffect(() => {
    if (teams.length > 0 && (!selectedTeamId || !teams.some((t) => t.id === selectedTeamId))) {
      setSelectedTeamId(teams[0].id);
    }
  }, [teams, selectedTeamId]);

  const minPoolBasePrice = useMemo(() => {
    const activeOrUpcoming = registrations.filter(
      (r) => r.status === 'upcoming' || r.status === 'reopened' || r.status === 'in_auction'
    );
    if (activeOrUpcoming.length === 0) return rules?.defaultBasePrice ?? 0;
    return activeOrUpcoming.reduce((min, r) => Math.min(min, Number(r.base_price)), Infinity);
  }, [registrations, rules?.defaultBasePrice]);

  const remainingSeconds = useMemo(() => {
    if (!session) return 0;
    if (session.status === 'paused' && session.timer_paused_remaining_ms !== null) {
      return Math.ceil(session.timer_paused_remaining_ms / 1000);
    }
    if (!session.timer_expires_at) return 0;
    const diff = new Date(session.timer_expires_at).getTime() - nowMs;
    return Math.max(0, Math.ceil(diff / 1000));
  }, [session, nowMs]);

  const nextBidInfo = useMemo(() => {
    if (!session || !rules || !currentReg) {
      return { requiredMinBid: 0, requiredIncrement: 0 };
    }
    return getMinimumNextBid(
      Number(session.current_bid_amount),
      Number(currentReg.base_price),
      session.bid_count,
      rules
    );
  }, [session, rules, currentReg]);

  const highestTeam = teams.find((t) => t.id === session?.current_highest_team_id) || null;
  const currency = rules?.currency || { code: 'INR' as const, symbol: '₹', notation: 'indian_cr_lakh' as const };

  const triggerStamp = (msg: string) => {
    setStampBanner(msg);
    setTimeout(() => setStampBanner(null), 2200);
  };

  const handlePlaceBid = async (teamId: string, amountOverride?: number) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const bidAmount = amountOverride ?? nextBidInfo.requiredMinBid;
      await rpcPlaceBid({
        sessionId: session.id,
        teamId,
        amount: bidAmount,
        source: 'auctioneer',
      });
      playBidChime();
      await loadLiveDetails(session.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bid rejected');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalize = async (outcome: 'sold' | 'unsold' | 'withdrawn' | 'rtm') => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      await rpcFinalizePlayerSale(session.id, outcome, outcome === 'rtm' ? rtmTeamId : undefined);
      if (outcome === 'sold' || outcome === 'rtm') playGavelSold();
      else playUnsoldBuzzer();
      triggerStamp(outcome === 'sold' || outcome === 'rtm' ? 'SOLD!' : outcome.toUpperCase());
      await onRefresh();
      await loadLiveDetails(session.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to finalise player');
    } finally {
      setBusy(false);
    }
  };

  const handleNextPlayer = async (specificRegId?: string) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const res = await rpcActivateNextPlayer(session.id, specificRegId);
      if (res?.empty_queue) {
        setError('Queue finished! Launch an Unsold Re-Auction Round below or mark session completed.');
      }
      await onRefresh();
      await loadLiveDetails(session.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load next player');
    } finally {
      setBusy(false);
    }
  };

  const handleStartUnsoldRound = async () => {
    if (!session || !rules) return;
    setBusy(true);
    setError(null);
    try {
      const engineRegs: AuctionPlayerRegistration[] = registrations.map((r) => ({
        registrationId: r.id,
        playerId: r.player_id,
        fullName: r.player.full_name,
        primaryRole: r.player.primary_role,
        isWicketkeeper: r.player.is_wicketkeeper,
        origin: r.player.player_origin,
        categoryName: r.category_name,
        basePrice: Number(r.base_price),
        status: r.status,
      }));
      const unsoldQueue = buildUnsoldRoundQueue(engineRegs, rules.unsoldRoundPolicy);
      if (unsoldQueue.length === 0) {
        setError('No unsold players available for re-auction.');
        setBusy(false);
        return;
      }
      const nextRound = session.round_number + 1;
      await supabase
        .from('auction_player_registrations')
        .update({ status: 'reopened' })
        .in('id', unsoldQueue.map((u) => u.registrationId));

      await supabase.from('auction_player_queue').insert(
        unsoldQueue.map((u, i) => ({
          session_id: session.id,
          registration_id: u.registrationId,
          order_index: i + 1,
          round_number: nextRound,
          state: 'queued',
        }))
      );
      await supabase
        .from('auction_sessions')
        .update({ round_number: nextRound })
        .eq('id', session.id);

      await onRefresh();
      await loadLiveDetails(session.id);
      triggerStamp(`ROUND ${nextRound} READY!`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to build unsold round');
    } finally {
      setBusy(false);
    }
  };

  if (!session || !rules) {
    return (
      <div className="comic-card-yellow bg-[#FEF08A] p-8 text-center text-slate-950 space-y-4">
        <h3 className="font-comic text-2xl uppercase">NO LIVE AUCTION SESSION SELECTED</h3>
        <p className="font-bebas text-sm text-slate-700">
          GO TO AUCTION SETUP TO CONFIGURE RULES AND CREATE A LIVE OR MOCK AUCTION SESSION.
        </p>
        {onNavigateToSetup && (
          <button
            type="button"
            onClick={onNavigateToSetup}
            className="comic-button px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-sky-500 text-white font-comic text-sm uppercase"
          >
            OPEN AUCTION SETUP & START SESSION →
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5 relative">
      {stampBanner && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 animate-bounce pointer-events-none">
          <div className="bg-gradient-to-r from-rose-600 via-amber-400 to-emerald-400 px-8 py-3 rounded-2xl border-4 border-black shadow-[6px_6px_0px_#000] -rotate-2">
            <span className="font-comic text-3xl text-white comic-text-shadow">{stampBanner}</span>
          </div>
        </div>
      )}

      {/* Session Switcher & Public Link Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={session.id}
            onChange={(e) => onSelectSession(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black font-comic text-xs text-slate-950 dark:text-white"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.status.toUpperCase()})
              </option>
            ))}
          </select>
          <span className="px-2.5 py-1 rounded-xl bg-[#FEF08A] text-slate-950 border-2 border-black font-comic text-xs">
            ROUND {session.round_number} {session.is_mock ? '• MOCK MODE' : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAccelOpen(true)}
            className="comic-button px-3.5 py-2 rounded-xl bg-amber-300 text-slate-950 font-comic text-xs"
          >
            ACCELERATED / TIEBREAKER
          </button>
          <button
            type="button"
            onClick={() => setShareLedOpen(true)}
            className="comic-button px-3.5 py-2 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs flex items-center gap-1.5"
          >
            <ComicIcon name="projector" size={16} />
            <span>SHARE LED / QR</span>
          </button>
          <Link
            href={`/live/${session.id}`}
            target="_blank"
            className="comic-button px-3.5 py-2 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-xs flex items-center gap-1.5"
          >
            <ComicIcon name="projector" size={16} />
            <span>OPEN PROJECTOR</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-500 text-white border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {error}
        </div>
      )}

      {(teams.length === 0 || registrations.length === 0) && (
        <div className="p-3 rounded-2xl bg-amber-300 text-slate-950 border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000] flex flex-wrap items-center justify-between gap-2">
          <span>
            {teams.length === 0 && 'No teams registered yet — add franchise teams in Teams & Franchises to accept bids. '}
            {registrations.length === 0 && 'No players registered yet — add players in Player Database or Excel Setup first.'}
          </span>
        </div>
      )}

      {/* Main CricketLive-Style Dark Bezel Monitor Console */}
      <div className="rounded-3xl sm:rounded-[2.2rem] p-3 sm:p-5 bg-[#0f172a] border-4 border-black shadow-[8px_8px_0px_#000] space-y-4">
        {/* Inner Cerulean Top Bar */}
        <div className="bg-[#0284c7] border-3 border-black rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-2">
            <span
              className={`w-3 h-3 rounded-full border border-black ${
                session.status === 'live' ? 'bg-rose-500 animate-ping' : 'bg-amber-300'
              }`}
            />
            <span className="font-comic text-lg uppercase tracking-wide">{session.title}</span>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`px-3 py-1 rounded-xl border-2 border-black font-mono font-black text-base flex items-center gap-1.5 ${
                remainingSeconds <= rules.warningThresholdSeconds && session.status === 'live'
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'bg-[#FEF08A] text-slate-950'
              }`}
            >
              <ComicIcon name="timer" size={16} />
              <span>{remainingSeconds}s</span>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await rpcToggleSessionPause(session.id, session.status === 'live');
                await loadLiveDetails(session.id);
              }}
              className="comic-button px-3 py-1 rounded-xl bg-white text-slate-950 font-comic text-xs"
            >
              {session.status === 'live' ? 'PAUSE' : 'RESUME'}
            </button>
          </div>
        </div>

        {/* Active Player + Bidding Console Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left 7 Cols: Active Player Card & Bid Feed */}
          <div className="lg:col-span-7 space-y-4">
            {currentReg ? (
              <div className="comic-card-yellow bg-[#FEF08A] comic-halftone-yellow p-4 sm:p-5 text-slate-950 space-y-4">
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                  {currentReg.player.photo_url ? (
                    <img
                      src={currentReg.player.photo_url}
                      alt={currentReg.player.full_name}
                      className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl border-3 border-black object-cover bg-white shadow-[4px_4px_0px_#000] shrink-0"
                    />
                  ) : (
                    <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl border-3 border-black bg-[#22d3ee] flex items-center justify-center font-comic text-4xl shadow-[4px_4px_0px_#000] shrink-0">
                      {currentReg.player.full_name.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="flex-1 text-center sm:text-left space-y-1.5">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                      <span className="px-2 py-0.5 rounded-lg bg-[#0284c7] text-white border border-black font-comic text-[11px]">
                        {currentReg.category_name}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-black font-comic text-[11px] uppercase">
                        {currentReg.player.player_origin}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-rose-500 text-white border border-black font-comic text-[11px] uppercase">
                        {currentReg.status.replace('_', ' ')}
                      </span>
                    </div>

                    <h2 className="font-comic text-3xl sm:text-4xl uppercase leading-none">
                      {currentReg.player.full_name}
                    </h2>

                    <p className="font-bebas text-base text-slate-800 uppercase">
                      {currentReg.player.primary_role.replace('_', ' ')} • {currentReg.player.batting_style} BAT •{' '}
                      {currentReg.player.bowling_style} BOWL • {currentReg.player.nationality}
                    </p>

                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-1">
                      <div className="px-3 py-1 rounded-xl bg-white border-2 border-black">
                        <span className="block font-bebas text-[10px] text-slate-600">BASE PRICE</span>
                        <span className="font-mono font-black text-sm">
                          {formatAuctionCurrency(Number(currentReg.base_price), currency)}
                        </span>
                      </div>
                      {currentReg.player.previous_teams?.length > 0 && (
                        <div className="px-3 py-1 rounded-xl bg-white border-2 border-black">
                          <span className="block font-bebas text-[10px] text-slate-600">PREV TEAMS</span>
                          <span className="font-comic text-xs">
                            {currentReg.player.previous_teams.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Current Bid & Highest Bidder Display */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t-2 border-black">
                  <div className="p-3 rounded-2xl bg-[#0f172a] text-white border-2 border-black">
                    <span className="block font-bebas text-xs text-cyan-300 uppercase">CURRENT HIGHEST BID</span>
                    <span className="font-mono font-black text-2xl text-amber-300 tabular-numbers">
                      {session.bid_count > 0
                        ? formatAuctionCurrency(Number(session.current_bid_amount), currency)
                        : 'NO BIDS YET'}
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-white border-2 border-black">
                    <span className="block font-bebas text-xs text-slate-600 uppercase">HOLDING TEAM</span>
                    <span className="font-comic text-lg text-slate-950 truncate block">
                      {highestTeam ? `${highestTeam.name} (${highestTeam.short_code})` : '—'}
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#86efac] border-2 border-black">
                    <span className="block font-bebas text-xs text-slate-800 uppercase">NEXT VALID BID</span>
                    <span className="font-mono font-black text-lg text-slate-950 tabular-numbers">
                      {formatAuctionCurrency(nextBidInfo.requiredMinBid, currency)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="comic-card-cyan bg-[#67e8f9] p-8 text-center text-slate-950 space-y-3">
                <h3 className="font-comic text-2xl uppercase">AUCTION BLOCK IS READY</h3>
                <p className="font-bebas text-sm text-slate-800">
                  CLICK &quot;NEXT PLAYER ON BLOCK&quot; TO START OR ADVANCE THE QUEUE.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleNextPlayer()}
                    className="comic-button px-5 py-2.5 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-sm"
                  >
                    NEXT PLAYER ON BLOCK
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleStartUnsoldRound}
                    className="comic-button px-5 py-2.5 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-sm"
                  >
                    START UNSOLD RE-AUCTION ROUND
                  </button>
                  {session.status !== 'completed' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await supabase
                          .from('auction_sessions')
                          .update({ status: 'completed', completed_at: new Date().toISOString() })
                          .eq('id', session.id);
                        await loadLiveDetails(session.id);
                        await onRefresh();
                        setBusy(false);
                      }}
                      className="comic-button px-5 py-2.5 rounded-xl bg-white text-slate-950 font-comic text-sm"
                    >
                      COMPLETE SESSION
                    </button>
                  )}
                </div>
                {registrations.some((r) => r.status === 'upcoming' || r.status === 'reopened') && (
                  <div className="pt-3 border-t-2 border-black/20 flex flex-wrap justify-center gap-1.5">
                    {registrations
                      .filter((r) => r.status === 'upcoming' || r.status === 'reopened')
                      .slice(0, 6)
                      .map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          disabled={busy}
                          onClick={() => handleNextPlayer(r.id)}
                          className="comic-button px-2.5 py-1 rounded-lg bg-white text-slate-950 font-comic text-[11px]"
                        >
                          ▶ {r.player.full_name}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* Live Bid History */}
            <div className="rounded-2xl bg-slate-900 border-2 border-slate-700 p-4 text-white space-y-2">
              <div className="flex items-center justify-between border-b border-slate-700 pb-2">
                <span className="font-comic text-sm text-amber-300 uppercase">LIVE BIDDING LEDGER</span>
                <span className="font-mono text-xs text-slate-400">{bids.length} recent bids</span>
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
                {bids.length === 0 ? (
                  <p className="text-slate-400 font-bebas">NO BIDS RECORDED IN THIS SESSION YET.</p>
                ) : (
                  bids.map((b) => {
                    const t = teams.find((tm) => tm.id === b.team_id);
                    return (
                      <div
                        key={b.id}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border ${
                          b.status === 'reverted'
                            ? 'bg-rose-950/50 border-rose-700 line-through opacity-60'
                            : 'bg-slate-800 border-slate-700'
                        }`}
                      >
                        <span className="font-comic text-cyan-300">
                          {t?.short_code || 'TEAM'} • {t?.name || 'Unknown'}
                        </span>
                        <span className="font-mono font-bold text-amber-300">
                          {formatAuctionCurrency(Number(b.amount), currency)} ({b.bid_source})
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Auctioneer Action Pad & Quick Team Bid Grid */}
          <div className="lg:col-span-5 space-y-4">
            {/* Auctioneer Control Pad */}
            <div className="comic-card-cyan bg-[#22d3ee] p-4 text-slate-950 space-y-3">
              <h3 className="font-comic text-base uppercase border-b-2 border-black pb-1.5">
                AUCTIONEER CONTROLS
              </h3>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy || Boolean(currentReg)}
                  onClick={() => handleNextPlayer()}
                  className="comic-button py-2.5 px-3 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-xs"
                >
                  ▶ NEXT PLAYER
                </button>
                <button
                  type="button"
                  disabled={busy || !currentReg || session.bid_count === 0}
                  onClick={() => handleFinalize('sold')}
                  className="comic-button py-2.5 px-3 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs"
                >
                  🔨 MARK SOLD
                </button>
                <button
                  type="button"
                  disabled={busy || !currentReg}
                  onClick={() => handleFinalize('unsold')}
                  className="comic-button py-2.5 px-3 rounded-xl bg-amber-400 text-slate-950 font-comic text-xs"
                >
                  ✖ MARK UNSOLD
                </button>
                <button
                  type="button"
                  disabled={busy || !currentReg || session.bid_count === 0}
                  onClick={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await rpcUndoLastBid(session.id);
                      await loadLiveDetails(session.id);
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Undo failed');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="comic-button py-2.5 px-3 rounded-xl bg-white text-slate-950 font-comic text-xs"
                >
                  ↩ UNDO LAST BID
                </button>
                <button
                  type="button"
                  disabled={busy || !currentReg}
                  onClick={() => handleFinalize('withdrawn')}
                  className="comic-button py-2 px-3 rounded-xl bg-rose-500 text-white font-comic text-xs"
                >
                  WITHDRAW PLAYER
                </button>
                {rules.allowRtm && (
                  <div className="flex gap-1">
                    <select
                      value={rtmTeamId}
                      onChange={(e) => setRtmTeamId(e.target.value)}
                      className="flex-1 min-w-0 px-1.5 py-1 rounded-lg bg-white border-2 border-black text-[10px] font-bold"
                    >
                      <option value="">RTM Team...</option>
                      {teams
                        .filter((t) => t.rtm_remaining > 0)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.short_code} ({t.rtm_remaining})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy || !currentReg || session.bid_count === 0 || !rtmTeamId}
                      onClick={() => handleFinalize('rtm')}
                      className="comic-button px-2.5 py-1 rounded-lg bg-indigo-500 text-white font-comic text-[10px]"
                    >
                      RTM
                    </button>
                  </div>
                )}
              </div>

              {/* Manual Bid Adjustment */}
              {currentReg && (
                <div className="pt-2 border-t-2 border-black space-y-1.5">
                  <span className="block font-bebas text-xs uppercase">
                    MANUAL BID / DIRECT TEAM ASSIGNMENT
                  </span>
                  <div className="flex gap-1.5">
                    <select
                      value={selectedTeamId}
                      onChange={(e) => setSelectedTeamId(e.target.value)}
                      className="flex-1 px-2 py-1.5 rounded-xl bg-white border-2 border-black text-xs font-bold"
                    >
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.short_code} — {t.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={customBidInput}
                      onChange={(e) => setCustomBidInput(e.target.value)}
                      placeholder={String(nextBidInfo.requiredMinBid)}
                      className="w-28 px-2 py-1.5 rounded-xl bg-white border-2 border-black text-xs font-mono font-bold"
                    />
                    <button
                      type="button"
                      disabled={busy || !selectedTeamId}
                      onClick={() =>
                        handlePlaceBid(
                          selectedTeamId,
                          customBidInput ? Number(customBidInput) : nextBidInfo.requiredMinBid
                        )
                      }
                      className="comic-button px-3 py-1.5 rounded-xl bg-[#0284c7] text-white font-comic text-xs"
                    >
                      BID
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 1-Tap Franchise Paddle Grid */}
            <div className="rounded-2xl bg-slate-900 border-2 border-slate-700 p-3.5 text-white space-y-2.5">
              <span className="block font-comic text-xs uppercase text-cyan-300">
                1-TAP TEAM BIDDING PADDLES
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
                {teams.map((team) => {
                  const st = teamStatsMap.get(team.id) || { squadCount: 0, overseasCount: 0, catCounts: {} };
                  const teamState: AuctionTeamState = {
                    id: team.id,
                    name: team.name,
                    shortCode: team.short_code,
                    initialBudget: Number(team.initial_budget),
                    remainingPurse: Number(team.remaining_purse),
                    totalSpent: Number(team.total_spent),
                    minSquadSize: team.min_squad_size,
                    maxSquadSize: team.max_squad_size,
                    maxOverseas: team.max_overseas,
                    rtmRemaining: team.rtm_remaining,
                    squadCount: st.squadCount,
                    overseasCount: st.overseasCount,
                    categoryCounts: st.catCounts,
                    categoryLimits: team.category_limits || {},
                  };

                  const maxSafe = calculateMaxSafeBid(
                    teamState,
                    minPoolBasePrice,
                    rules.enforceMinSquadReserve,
                    rules.maxBidCap
                  );

                  const validation = currentReg
                    ? validateBid({
                        session: {
                          sessionId: session.id,
                          status: session.status,
                          currentPlayer: {
                            registrationId: currentReg.id,
                            playerId: currentReg.player_id,
                            fullName: currentReg.player.full_name,
                            primaryRole: currentReg.player.primary_role,
                            isWicketkeeper: currentReg.player.is_wicketkeeper,
                            origin: currentReg.player.player_origin,
                            categoryName: currentReg.category_name,
                            basePrice: Number(currentReg.base_price),
                            status: currentReg.status,
                          },
                          currentBidAmount: Number(session.current_bid_amount),
                          currentHighestTeamId: session.current_highest_team_id,
                          previousBidAmount: session.previous_bid_amount ? Number(session.previous_bid_amount) : null,
                          bidCount: session.bid_count,
                          timerExpiresAtMs: session.timer_expires_at ? new Date(session.timer_expires_at).getTime() : null,
                          nowMs,
                        },
                        team: teamState,
                        rules,
                        proposedAmount: nextBidInfo.requiredMinBid,
                        source: 'auctioneer',
                        minPoolBasePrice,
                        bypassTimerCheck: true,
                      })
                    : { valid: false, reason: 'No active player' };

                  const isLeading = session.current_highest_team_id === team.id;

                  return (
                    <button
                      key={team.id}
                      type="button"
                      disabled={busy || !validation.valid}
                      onClick={() => handlePlaceBid(team.id)}
                      title={validation.reason || `Bid ${formatAuctionCurrency(nextBidInfo.requiredMinBid, currency)}`}
                      className={`p-2.5 rounded-xl border-2 border-black text-left transition ${
                        isLeading
                          ? 'bg-[#FEF08A] text-slate-950 ring-2 ring-emerald-400'
                          : validation.valid
                          ? 'bg-slate-800 hover:bg-slate-700 text-white'
                          : 'bg-slate-950 text-slate-500 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-comic text-sm truncate">{team.short_code}</span>
                        <span className="font-mono text-[11px] font-black text-emerald-400">
                          {formatAuctionCurrency(Number(team.remaining_purse), currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-bebas mt-0.5">
                        <span>
                          SQ {st.squadCount}/{team.max_squad_size} • OS {st.overseasCount}/{team.max_overseas}
                        </span>
                        <span>MAX {formatAuctionCurrency(maxSafe, currency)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      <ShareLedModal
        isOpen={shareLedOpen}
        onClose={() => setShareLedOpen(false)}
        sessionId={session.id}
        sessionTitle={session.title}
      />

      <AcceleratedRoundModal
        isOpen={accelOpen}
        onClose={() => setAccelOpen(false)}
        session={session}
        registrations={registrations}
        teams={teams}
        currency={currency}
        onLaunched={async () => {
          await onRefresh();
          await loadLiveDetails(session.id);
        }}
      />
    </div>
  );
}
