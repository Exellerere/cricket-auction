'use client';

import React, { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { formatAuctionCurrency } from '@auction/engine';
import type {
  AuctionConfigRow,
  AuctionSessionRow,
  RegistrationWithPlayer,
  TeamRow,
} from '@/lib/auction-api';
import { toEngineRules } from '@/lib/auction-api';
import {
  playBidChime,
  playGavelSold,
  playTimerTick,
  playUnsoldBuzzer,
  setAuctionSoundEnabled,
} from '@/lib/audio-effects';

interface RecentSaleItem {
  id: string;
  sold_price: number;
  sale_type: string;
  player: { full_name: string; primary_role: string } | null;
  team: { name: string; short_code: string; primary_color?: string | null } | null;
}

interface SquadSlotCount {
  team_id: string;
  is_overseas: boolean;
}

function PublicLedDisplayContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const sessionId = (params?.sessionId as string) || '';

  const themeMode = searchParams.get('theme') === 'comic' ? 'comic' : 'arena';
  const showStats = searchParams.get('stats') !== '0';
  const showPurses = searchParams.get('purses') !== '0';
  const [soundEnabled, setSoundEnabled] = useState(searchParams.get('sound') !== '0');

  const [session, setSession] = useState<AuctionSessionRow | null>(null);
  const [config, setConfig] = useState<AuctionConfigRow | null>(null);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [squadCounts, setSquadCounts] = useState<Record<string, { total: number; overseas: number }>>({});
  const [currentReg, setCurrentReg] = useState<RegistrationWithPlayer | null>(null);
  const [recentSales, setRecentSales] = useState<RecentSaleItem[]>([]);
  const [upcomingQueue, setUpcomingQueue] = useState<{ id: string; player_name: string; category: string }[]>([]);
  const [nowMs, setNowMs] = useState(Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [celebration, setCelebration] = useState<{
    title: string;
    subtitle: string;
    tone: 'sold' | 'unsold';
  } | null>(null);

  const prevBidCountRef = useRef<number>(0);
  const prevLastSaleIdRef = useRef<string | null>(null);
  const prevTickSecondRef = useRef<number>(0);

  const loadSnapshot = useCallback(async () => {
    if (!sessionId || sessionId === 'demo') return;

    const { data: sData } = await supabase
      .from('auction_sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle();

    if (!sData) return;
    const s = sData as AuctionSessionRow;

    if (s.bid_count > prevBidCountRef.current && s.bid_count > 0) {
      playBidChime();
    }
    prevBidCountRef.current = s.bid_count;
    setSession(s);

    const [{ data: cData }, { data: tData }, { data: salesData }, { data: qData }, { data: sqData }] =
      await Promise.all([
        supabase.from('auction_configurations').select('*').eq('id', s.config_id).maybeSingle(),
        supabase.from('auction_teams').select('*').eq('tournament_id', s.tournament_id).order('name', { ascending: true }),
        supabase
          .from('auction_sales')
          .select('id, sold_price, sale_type, player:auction_players(full_name, primary_role), team:auction_teams(name, short_code, primary_color)')
          .eq('session_id', s.id)
          .eq('is_reversed', false)
          .order('sold_at', { ascending: false })
          .limit(6),
        supabase
          .from('auction_player_queue')
          .select('id, registration:auction_player_registrations(category_name, player:auction_players(full_name))')
          .eq('session_id', s.id)
          .eq('round_number', s.round_number)
          .eq('state', 'queued')
          .order('order_index', { ascending: true })
          .limit(5),
        supabase.from('auction_squads').select('team_id, is_overseas').eq('tournament_id', s.tournament_id),
      ]);

    const parsedConfig = (cData as AuctionConfigRow) || null;
    if (parsedConfig) setConfig(parsedConfig);
    if (tData) setTeams(tData as TeamRow[]);

    if (sqData) {
      const map: Record<string, { total: number; overseas: number }> = {};
      for (const row of sqData as SquadSlotCount[]) {
        const cur = map[row.team_id] || { total: 0, overseas: 0 };
        cur.total += 1;
        if (row.is_overseas) cur.overseas += 1;
        map[row.team_id] = cur;
      }
      setSquadCounts(map);
    }

    if (salesData) {
      const list = salesData as unknown as RecentSaleItem[];
      if (list[0] && prevLastSaleIdRef.current && list[0].id !== prevLastSaleIdRef.current) {
        const latest = list[0];
        const curCfg = parsedConfig ? toEngineRules(parsedConfig).currency : undefined;
        if (latest.sale_type === 'auction' || latest.sale_type === 'rtm') {
          playGavelSold();
          setCelebration({
            title: 'SOLD!',
            subtitle: `${latest.player?.full_name || 'Player'} → ${latest.team?.name || 'Team'} (${formatAuctionCurrency(Number(latest.sold_price), curCfg)})`,
            tone: 'sold',
          });
        } else {
          playUnsoldBuzzer();
          setCelebration({
            title: latest.sale_type.toUpperCase(),
            subtitle: latest.player?.full_name || 'Player',
            tone: 'unsold',
          });
        }
        setTimeout(() => setCelebration(null), 4000);
      }
      if (list[0]) prevLastSaleIdRef.current = list[0].id;
      setRecentSales(list);
    }

    if (qData) {
      setUpcomingQueue(
        (qData as unknown as { id: string; registration: { category_name: string; player: { full_name: string } } }[]).map(
          (row) => ({
            id: row.id,
            player_name: row.registration?.player?.full_name || 'Player',
            category: row.registration?.category_name || 'Pool',
          })
        )
      );
    }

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
  }, [sessionId]);

  useEffect(() => {
    setAuctionSoundEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    loadSnapshot();
    if (!sessionId || sessionId === 'demo') return;

    const channel = supabase
      .channel(`public_led_${sessionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_sessions', filter: `id=eq.${sessionId}` },
        () => loadSnapshot()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_sales', filter: `session_id=eq.${sessionId}` },
        () => loadSnapshot()
      )
      .subscribe();

    const poll = setInterval(loadSnapshot, 2500);
    const clock = setInterval(() => setNowMs(Date.now()), 250);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'f') {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
        else document.exitFullscreen?.().catch(() => {});
      } else if (e.key.toLowerCase() === 'm') {
        setSoundEnabled((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
      clearInterval(clock);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sessionId, loadSnapshot]);

  const toggleFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const rules = config ? toEngineRules(config) : null;
  const currency = rules?.currency || { code: 'INR' as const, symbol: '₹', notation: 'indian_cr_lakh' as const };
  const highestTeam = teams.find((t) => t.id === session?.current_highest_team_id) || null;
  const remainingSeconds =
    session?.status === 'paused' && session.timer_paused_remaining_ms !== null
      ? Math.ceil(session.timer_paused_remaining_ms / 1000)
      : session?.timer_expires_at
      ? Math.max(0, Math.ceil((new Date(session.timer_expires_at).getTime() - nowMs) / 1000))
      : 0;

  useEffect(() => {
    if (
      session?.status === 'live' &&
      remainingSeconds > 0 &&
      remainingSeconds <= (rules?.warningThresholdSeconds ?? 5) &&
      remainingSeconds !== prevTickSecondRef.current
    ) {
      prevTickSecondRef.current = remainingSeconds;
      playTimerTick();
    }
  }, [remainingSeconds, session?.status, rules?.warningThresholdSeconds]);

  const playerStats = (currentReg?.player?.stats || {}) as Record<string, string | number | undefined>;
  const timerPercent =
    rules?.timerSeconds && remainingSeconds > 0
      ? Math.min(100, Math.round((remainingSeconds / rules.timerSeconds) * 100))
      : 0;

  return (
    <div
      className={`min-h-screen p-4 sm:p-6 flex flex-col justify-between gap-4 select-none relative overflow-hidden ${
        themeMode === 'comic'
          ? 'bg-[#BAE6FD] comic-halftone-sky text-slate-950'
          : 'bg-[#0B1120] text-white'
      }`}
    >
      {/* Celebration Stamp Overlay */}
      {celebration && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs pointer-events-none">
          <div
            className={`px-12 py-8 rounded-[2.5rem] border-4 border-black shadow-[10px_10px_0px_#000] text-center -rotate-2 animate-bounce ${
              celebration.tone === 'sold'
                ? 'bg-gradient-to-r from-emerald-400 via-yellow-300 to-amber-400 text-slate-950'
                : 'bg-rose-500 text-white'
            }`}
          >
            <div className="font-comic text-6xl sm:text-8xl tracking-wider leading-none">
              {celebration.title}
            </div>
            <div className="font-bebas text-2xl sm:text-4xl mt-2 uppercase font-black">
              {celebration.subtitle}
            </div>
          </div>
        </div>
      )}

      {/* Top Broadcast Header */}
      <div className="bg-[#0284c7] border-4 border-black rounded-3xl px-5 py-3 shadow-[6px_6px_0px_#000] flex flex-wrap items-center justify-between gap-3 text-white">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`px-3 py-1 rounded-xl border-2 border-black font-comic text-sm uppercase shrink-0 ${
              session?.status === 'live' ? 'bg-rose-500 animate-pulse' : 'bg-amber-400 text-slate-950'
            }`}
          >
            {session?.status === 'live' ? 'LIVE AUCTION' : session?.status?.toUpperCase() || 'VENUE LED'}
          </span>
          <h1 className="comic-title-3d text-2xl sm:text-4xl tracking-wider truncate">
            {session?.title || 'PITCHPULSE PUBLIC VENUE DISPLAY'}
          </h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className={`px-4 py-1.5 rounded-2xl border-3 border-black font-mono font-black text-2xl ${
              remainingSeconds <= (rules?.warningThresholdSeconds ?? 5) && session?.status === 'live'
                ? 'bg-rose-500 text-white animate-pulse'
                : 'bg-[#FEF08A] text-slate-950'
            }`}
          >
            {remainingSeconds}s
          </div>
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className="comic-button px-3 py-2 rounded-xl bg-white text-slate-950 font-comic text-xs uppercase"
          >
            {soundEnabled ? 'SOUND ON' : 'MUTED'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="comic-button px-4 py-2 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-xs uppercase"
          >
            {isFullscreen ? 'EXIT FULL' : 'FULLSCREEN (F)'}
          </button>
        </div>
      </div>

      {/* Countdown Progress Strip */}
      {session?.status === 'live' && currentReg && (
        <div className="h-3 rounded-full bg-slate-800 border-2 border-black overflow-hidden">
          <div
            className={`h-full transition-all duration-200 ${
              remainingSeconds <= (rules?.warningThresholdSeconds ?? 5) ? 'bg-rose-500' : 'bg-[#4ade80]'
            }`}
            style={{ width: `${timerPercent}%` }}
          />
        </div>
      )}

      {/* Center Stage: Current Player + Current Bid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1">
        <div className="lg:col-span-8 rounded-[2rem] bg-[#FEF08A] comic-halftone-yellow text-slate-950 border-4 border-black shadow-[8px_8px_0px_#000] p-5 sm:p-7 flex flex-col justify-between">
          {currentReg && session ? (
            <div className="space-y-5 my-auto">
              <div className="flex flex-col md:flex-row items-center gap-6">
                {currentReg.player.photo_url ? (
                  <img
                    src={currentReg.player.photo_url}
                    alt={currentReg.player.full_name}
                    className="w-48 h-48 sm:w-64 sm:h-64 rounded-3xl border-4 border-black object-cover shadow-[6px_6px_0px_#000] bg-white shrink-0"
                  />
                ) : (
                  <div className="w-48 h-48 sm:w-64 sm:h-64 rounded-3xl border-4 border-black bg-[#22d3ee] flex items-center justify-center font-comic text-7xl shadow-[6px_6px_0px_#000] shrink-0">
                    {currentReg.player.full_name.slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="flex-1 space-y-3 text-center md:text-left min-w-0">
                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                    <span className="px-3 py-1 rounded-xl bg-[#0284c7] text-white border-2 border-black font-comic text-sm">
                      {currentReg.category_name}
                    </span>
                    <span className="px-3 py-1 rounded-xl bg-white border-2 border-black font-comic text-sm uppercase">
                      {currentReg.player.player_origin} • {currentReg.player.nationality}
                    </span>
                    {currentReg.player.age && (
                      <span className="px-3 py-1 rounded-xl bg-amber-300 border-2 border-black font-comic text-sm">
                        AGE {currentReg.player.age}
                      </span>
                    )}
                  </div>

                  <h2 className="font-comic text-4xl sm:text-6xl lg:text-7xl uppercase leading-none break-words">
                    {currentReg.player.full_name}
                  </h2>

                  <p className="font-bebas text-xl sm:text-2xl text-slate-800 uppercase">
                    {currentReg.player.primary_role.replace('_', ' ')} • {currentReg.player.batting_style} BAT •{' '}
                    {currentReg.player.bowling_style} BOWL
                    {currentReg.player.previous_teams?.length > 0
                      ? ` • PREV: ${currentReg.player.previous_teams.join(', ')}`
                      : ''}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div className="p-4 rounded-2xl bg-[#0f172a] text-white border-3 border-black shadow-[4px_4px_0px_#000]">
                      <span className="block font-bebas text-sm text-cyan-300">
                        {session.bid_count > 0 ? 'CURRENT HIGHEST BID' : 'OPENING BASE PRICE'}
                      </span>
                      <span className="font-mono font-black text-3xl sm:text-5xl text-amber-300 tabular-numbers">
                        {session.bid_count > 0
                          ? formatAuctionCurrency(Number(session.current_bid_amount), currency)
                          : formatAuctionCurrency(Number(currentReg.base_price), currency)}
                      </span>
                      {session.previous_bid_amount && (
                        <span className="block font-mono text-xs text-slate-400 mt-1">
                          PREV BID: {formatAuctionCurrency(Number(session.previous_bid_amount), currency)}
                        </span>
                      )}
                    </div>

                    <div
                      className="p-4 rounded-2xl border-3 border-black shadow-[4px_4px_0px_#000] flex items-center gap-3"
                      style={{
                        backgroundColor: highestTeam ? '#4ade80' : '#ffffff',
                        color: '#09090b',
                      }}
                    >
                      {highestTeam?.logo_url ? (
                        <img
                          src={highestTeam.logo_url}
                          alt={highestTeam.name}
                          className="w-14 h-14 rounded-2xl border-2 border-black object-cover bg-white shrink-0"
                        />
                      ) : highestTeam ? (
                        <div
                          className="w-14 h-14 rounded-2xl border-2 border-black flex items-center justify-center font-comic text-xl text-white shrink-0"
                          style={{ backgroundColor: highestTeam.primary_color || '#0284c7' }}
                        >
                          {highestTeam.short_code}
                        </div>
                      ) : null}
                      <div className="min-w-0">
                        <span className="block font-bebas text-sm text-slate-800">LEADING FRANCHISE</span>
                        <span className="font-comic text-2xl sm:text-3xl uppercase block truncate">
                          {highestTeam ? highestTeam.name : 'OPENING BID'}
                        </span>
                        <span className="block font-mono text-xs font-black">
                          {highestTeam
                            ? `BID #${session.bid_count} • ${highestTeam.short_code}`
                            : 'AWAITING FIRST PADDLE'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Player Career Stats Strip */}
              {showStats && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3 border-t-3 border-black">
                  {[
                    { label: 'MATCHES', val: playerStats.matches ?? '—' },
                    { label: 'RUNS', val: playerStats.runs ?? '—' },
                    { label: 'STRIKE RATE', val: playerStats.strike_rate ?? playerStats.sr ?? '—' },
                    { label: 'WICKETS', val: playerStats.wickets ?? '—' },
                    { label: 'ECONOMY', val: playerStats.economy ?? playerStats.econ ?? '—' },
                  ].map((st) => (
                    <div
                      key={st.label}
                      className="p-2.5 rounded-xl bg-white border-2 border-black text-center shadow-[2px_2px_0px_#000]"
                    >
                      <span className="block font-bebas text-xs text-slate-600">{st.label}</span>
                      <span className="font-mono font-black text-lg text-slate-950">{String(st.val)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="my-auto text-center space-y-3 py-14">
              <div className="inline-block px-4 py-1.5 rounded-2xl bg-[#0284c7] text-white border-2 border-black font-comic text-sm">
                PROJECTOR & VENUE LED READY
              </div>
              <h2 className="font-comic text-4xl sm:text-6xl uppercase">
                {session ? 'AWAITING NEXT PLAYER ON STAGE' : 'READY TO BROADCAST LIVE AUCTION'}
              </h2>
              <p className="font-bebas text-xl text-slate-700">
                REAL-TIME BIDS, PLAYER STATS, AND FRANCHISE PURSES UPDATE AUTOMATICALLY WITHOUT REFRESHING.
              </p>
            </div>
          )}
        </div>

        {/* Right Side: Recent Sales & Upcoming Queue */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl bg-[#22d3ee] text-slate-950 border-4 border-black shadow-[6px_6px_0px_#000] p-4 space-y-2.5">
            <h3 className="font-comic text-xl uppercase border-b-2 border-black pb-1">
              RECENTLY SOLD / RESULTS
            </h3>
            {recentSales.length === 0 ? (
              <p className="font-bebas text-sm text-slate-800">NO COMPLETED LOTS YET.</p>
            ) : (
              recentSales.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl bg-white border-2 border-black flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-comic text-base truncate">{item.player?.full_name || 'Player'}</p>
                    <p className="font-bebas text-xs text-slate-600">
                      {item.team ? `${item.team.short_code} • ${item.team.name}` : item.sale_type.toUpperCase()}
                    </p>
                  </div>
                  <span className="font-mono font-black text-base text-emerald-700 shrink-0">
                    {item.sold_price > 0
                      ? formatAuctionCurrency(Number(item.sold_price), currency)
                      : item.sale_type.toUpperCase()}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="rounded-3xl bg-[#86efac] text-slate-950 border-4 border-black shadow-[6px_6px_0px_#000] p-4 space-y-2">
            <h3 className="font-comic text-xl uppercase border-b-2 border-black pb-1">
              ON DECK (UPCOMING)
            </h3>
            {upcomingQueue.length === 0 ? (
              <p className="font-bebas text-sm text-slate-800">QUEUE EMPTY.</p>
            ) : (
              upcomingQueue.map((q) => (
                <div
                  key={q.id}
                  className="px-3 py-2 rounded-xl bg-white border-2 border-black flex items-center justify-between text-sm"
                >
                  <span className="font-comic truncate">{q.player_name}</span>
                  <span className="font-bebas text-slate-700">{q.category}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Franchise Purse + Squad Ticker */}
      {showPurses && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {teams.map((t) => {
            const sq = squadCounts[t.id] || { total: 0, overseas: 0 };
            return (
              <div
                key={t.id}
                className={`p-2.5 rounded-2xl border-3 border-black text-slate-950 ${
                  session?.current_highest_team_id === t.id ? 'bg-[#FEF08A] ring-4 ring-emerald-400' : 'bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="font-comic text-sm truncate">{t.short_code}</p>
                  <span className="font-mono text-[10px] font-bold text-slate-600">
                    {sq.total}/{t.max_squad_size}
                  </span>
                </div>
                <p className="font-mono font-black text-xs text-emerald-700">
                  {formatAuctionCurrency(Number(t.remaining_purse), currency)}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function PublicLedDisplayPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0B1120] text-white p-8 font-comic text-2xl">LOADING VENUE LED DISPLAY...</div>}>
      <PublicLedDisplayContent />
    </Suspense>
  );
}
