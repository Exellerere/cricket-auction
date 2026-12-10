'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { ThemeProvider } from '@/components/ThemeContext';
import { AuthModal } from '@/components/AuthModal';
import { ComicIcon } from '@/components/ComicIcons';
import { supabase } from '@/lib/supabase';
import {
  rpcPlaceBid,
  toEngineRules,
  type AuctionConfigRow,
  type AuctionSessionRow,
  type TeamRow,
  type RegistrationWithPlayer,
} from '@/lib/auction-api';
import {
  calculateMaxSafeBid,
  formatAuctionCurrency,
  getMinimumNextBid,
  validateBid,
  type AuctionTeamState,
} from '@auction/engine';

function TeamRepPortalContent() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [myTeams, setMyTeams] = useState<TeamRow[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [session, setSession] = useState<AuctionSessionRow | null>(null);
  const [config, setConfig] = useState<AuctionConfigRow | null>(null);
  const [currentReg, setCurrentReg] = useState<RegistrationWithPlayer | null>(null);
  const [squadCount, setSquadCount] = useState(0);
  const [overseasCount, setOverseasCount] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedTeam = myTeams.find((t) => t.id === selectedTeamId) || myTeams[0] || null;

  const loadRepState = useCallback(async (uid: string) => {
    const { data: memberships } = await supabase
      .from('auction_team_members')
      .select('team_id')
      .eq('user_id', uid);

    const teamIds = (memberships || []).map((m) => m.team_id);
    if (teamIds.length === 0) {
      setMyTeams([]);
      return;
    }

    const { data: teamsData } = await supabase.from('auction_teams').select('*').in('id', teamIds);
    const loadedTeams = (teamsData || []) as TeamRow[];
    setMyTeams(loadedTeams);

    const activeTeam = loadedTeams.find((t) => t.id === selectedTeamId) || loadedTeams[0];
    if (!activeTeam) return;
    if (!selectedTeamId) setSelectedTeamId(activeTeam.id);

    const [{ data: sessData }, { data: cfgData }, { data: sqData }] = await Promise.all([
      supabase
        .from('auction_sessions')
        .select('*')
        .eq('tournament_id', activeTeam.tournament_id)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('auction_configurations')
        .select('*')
        .eq('tournament_id', activeTeam.tournament_id)
        .limit(1)
        .maybeSingle(),
      supabase
        .from('auction_squads')
        .select('is_overseas')
        .eq('team_id', activeTeam.id),
    ]);

    setConfig((cfgData as AuctionConfigRow) || null);
    setSquadCount((sqData || []).length);
    setOverseasCount((sqData || []).filter((s) => s.is_overseas).length);

    if (sessData) {
      const s = sessData as AuctionSessionRow;
      setSession(s);
      if (s.current_registration_id) {
        const { data: regData } = await supabase
          .from('auction_player_registrations')
          .select('*, player:auction_players(*)')
          .eq('id', s.current_registration_id)
          .maybeSingle();
        setCurrentReg((regData as unknown as RegistrationWithPlayer) || null);
      } else {
        setCurrentReg(null);
      }
    }
  }, [selectedTeamId]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUserId(data.user.id);
        supabase
          .from('auction_profiles')
          .upsert({
            id: data.user.id,
            email: data.user.email || null,
            full_name: (data.user.user_metadata?.full_name as string) || data.user.email?.split('@')[0] || 'Team Rep',
          })
          .then(() => loadRepState(data.user!.id));
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, s) => {
      const uid = s?.user?.id || null;
      setUserId(uid);
      if (uid) loadRepState(uid);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadRepState]);

  useEffect(() => {
    if (!userId || !session?.id) return;
    const ch = supabase
      .channel(`rep_live_${session.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_sessions', filter: `id=eq.${session.id}` },
        () => loadRepState(userId)
      )
      .subscribe();
    const timer = setInterval(() => setNowMs(Date.now()), 250);
    return () => {
      supabase.removeChannel(ch);
      clearInterval(timer);
    };
  }, [userId, session?.id, loadRepState]);

  const rules = useMemo(() => (config ? toEngineRules(config) : null), [config]);
  const currency = rules?.currency || { code: 'INR' as const, symbol: '₹', notation: 'indian_cr_lakh' as const };

  const nextBid = useMemo(() => {
    if (!session || !rules || !currentReg) return { requiredMinBid: 0, requiredIncrement: 0 };
    return getMinimumNextBid(
      Number(session.current_bid_amount),
      Number(currentReg.base_price),
      session.bid_count,
      rules
    );
  }, [session, rules, currentReg]);

  const teamState: AuctionTeamState | null = selectedTeam
    ? {
        id: selectedTeam.id,
        name: selectedTeam.name,
        shortCode: selectedTeam.short_code,
        initialBudget: Number(selectedTeam.initial_budget),
        remainingPurse: Number(selectedTeam.remaining_purse),
        totalSpent: Number(selectedTeam.total_spent),
        minSquadSize: selectedTeam.min_squad_size,
        maxSquadSize: selectedTeam.max_squad_size,
        maxOverseas: selectedTeam.max_overseas,
        rtmRemaining: selectedTeam.rtm_remaining,
        squadCount,
        overseasCount,
        categoryCounts: {},
        categoryLimits: selectedTeam.category_limits || {},
      }
    : null;

  const maxSafe = teamState && rules
    ? calculateMaxSafeBid(teamState, rules.defaultBasePrice, rules.enforceMinSquadReserve, rules.maxBidCap)
    : 0;

  const bidCheck =
    session && teamState && rules && currentReg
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
            previousBidAmount: null,
            bidCount: session.bid_count,
            timerExpiresAtMs: session.timer_expires_at ? new Date(session.timer_expires_at).getTime() : null,
            nowMs,
          },
          team: teamState,
          rules,
          proposedAmount: nextBid.requiredMinBid,
          source: 'team_rep',
        })
      : null;

  const remainingSec = session?.timer_expires_at
    ? Math.max(0, Math.ceil((new Date(session.timer_expires_at).getTime() - nowMs) / 1000))
    : 0;

  const handlePlaceRepBid = async () => {
    if (!session || !selectedTeam) return;
    setBusy(true);
    setError(null);
    try {
      await rpcPlaceBid({
        sessionId: session.id,
        teamId: selectedTeam.id,
        amount: nextBid.requiredMinBid,
        source: 'team_rep',
      });
      if (userId) await loadRepState(userId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bid rejected');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#BAE6FD] dark:bg-[#0B1120] comic-halftone-sky dark:bg-none p-4 sm:p-6">
      <div className="max-w-xl mx-auto space-y-4">
        <div className="flex items-center justify-between bg-[#0284c7] text-white p-3.5 rounded-2xl border-3 border-black shadow-[4px_4px_0px_#000]">
          <div className="flex items-center gap-2">
            <ComicIcon name="gavel" size={22} />
            <span className="font-comic text-xl uppercase">TEAM REP PORTAL</span>
          </div>
          <Link href="/" className="comic-button px-3 py-1 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs">
            DASHBOARD
          </Link>
        </div>

        {!userId ? (
          <div className="comic-card-yellow bg-[#FEF08A] p-6 text-center text-slate-950 space-y-3">
            <h2 className="font-comic text-2xl uppercase">SIGN IN REQUIRED</h2>
            <p className="font-bebas text-sm">
              LOG IN WITH YOUR ASSIGNED TEAM REPRESENTATIVE ACCOUNT TO PLACE BIDS.
            </p>
            <button
              onClick={() => setAuthOpen(true)}
              className="comic-button px-5 py-2.5 rounded-xl bg-[#0284c7] text-white font-comic text-sm"
            >
              SIGN IN
            </button>
          </div>
        ) : !selectedTeam ? (
          <div className="comic-card-yellow bg-[#FEF08A] p-6 text-center text-slate-950 space-y-2">
            <h2 className="font-comic text-xl uppercase">NO TEAM ASSIGNED TO YOUR ACCOUNT</h2>
            <p className="font-bebas text-sm">
              ASK YOUR TOURNAMENT ADMIN TO ASSIGN YOUR EMAIL AS A TEAM REPRESENTATIVE IN TEAMS MANAGEMENT.
            </p>
          </div>
        ) : (
          <>
            {myTeams.length > 1 && (
              <select
                value={selectedTeam.id}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border-2 border-black font-comic text-sm text-slate-950"
              >
                {myTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.short_code})
                  </option>
                ))}
              </select>
            )}

            {/* Team Purse & Squad Metrics */}
            <div className="comic-card-yellow bg-[#FEF08A] p-4 text-slate-950 grid grid-cols-2 gap-3">
              <div>
                <span className="block font-bebas text-xs text-slate-700">REMAINING PURSE</span>
                <span className="font-mono font-black text-xl text-emerald-700">
                  {formatAuctionCurrency(Number(selectedTeam.remaining_purse), currency)}
                </span>
              </div>
              <div>
                <span className="block font-bebas text-xs text-slate-700">MAX SAFE BID</span>
                <span className="font-mono font-black text-xl text-sky-700">
                  {formatAuctionCurrency(maxSafe, currency)}
                </span>
              </div>
              <div className="text-xs font-bold">
                Squad: {squadCount}/{selectedTeam.max_squad_size} (Min {selectedTeam.min_squad_size})
              </div>
              <div className="text-xs font-bold">
                Overseas: {overseasCount}/{selectedTeam.max_overseas}
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500 text-white border-2 border-black text-xs font-bold">
                {error}
              </div>
            )}

            {/* Live Block & 1-Tap Bid Button */}
            <div className="rounded-3xl p-4 bg-[#0f172a] border-4 border-black shadow-[6px_6px_0px_#000] text-white space-y-4">
              {currentReg && session ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#0284c7] font-comic text-xs uppercase">
                      {currentReg.category_name}
                    </span>
                    <span className="font-mono font-black text-lg text-amber-300">{remainingSec}s</span>
                  </div>

                  <div>
                    <h2 className="font-comic text-3xl text-amber-300 uppercase">{currentReg.player.full_name}</h2>
                    <p className="font-bebas text-sm text-slate-300">
                      {currentReg.player.primary_role.replace('_', ' ')} • {currentReg.player.player_origin} • BASE{' '}
                      {formatAuctionCurrency(Number(currentReg.base_price), currency)}
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-800 border-2 border-slate-700 flex items-center justify-between">
                    <div>
                      <span className="block font-bebas text-xs text-slate-400">CURRENT BID</span>
                      <span className="font-mono font-black text-2xl text-emerald-400">
                        {session.bid_count > 0
                          ? formatAuctionCurrency(Number(session.current_bid_amount), currency)
                          : 'OPENING'}
                      </span>
                    </div>
                    <span className="font-comic text-sm text-amber-300">
                      {session.current_highest_team_id === selectedTeam.id ? 'YOU LEAD!' : ''}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={busy || !bidCheck?.valid}
                    onClick={handlePlaceRepBid}
                    className="comic-button w-full py-4 rounded-2xl bg-[#4ade80] hover:bg-emerald-300 text-slate-950 font-comic text-xl uppercase"
                  >
                    {session.current_highest_team_id === selectedTeam.id
                      ? 'HIGHEST BIDDER'
                      : bidCheck?.valid
                      ? `BID ${formatAuctionCurrency(nextBid.requiredMinBid, currency)}`
                      : bidCheck?.reason || 'BIDDING LOCKED'}
                  </button>
                </>
              ) : (
                <p className="text-center py-8 font-comic text-lg text-cyan-300">
                  WAITING FOR NEXT PLAYER ON THE AUCTION BLOCK...
                </p>
              )}
            </div>
          </>
        )}
      </div>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}

export default function TeamRepPortalPage() {
  return (
    <ThemeProvider>
      <TeamRepPortalContent />
    </ThemeProvider>
  );
}
