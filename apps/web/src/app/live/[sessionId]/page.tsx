'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { formatAuctionCurrency } from '@auction/engine';
import type {
  AuctionConfigRow,
  AuctionSessionRow,
  RegistrationWithPlayer,
  TeamRow,
} from '@/lib/auction-api';
import { toEngineRules } from '@/lib/auction-api';

interface RecentSaleItem {
  id: string;
  sold_price: number;
  sale_type: string;
  player: { full_name: string; primary_role: string } | null;
  team: { name: string; short_code: string } | null;
}

export default function PublicLedDisplayPage() {
  const params = useParams();
  const sessionId = (params?.sessionId as string) || '';

  const [session, setSession] = useState<AuctionSessionRow | null>(null);
  const [config, setConfig] = useState<AuctionConfigRow | null>(null);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [currentReg, setCurrentReg] = useState<RegistrationWithPlayer | null>(null);
  const [recentSales, setRecentSales] = useState<RecentSaleItem[]>([]);
  const [upcomingQueue, setUpcomingQueue] = useState<{ id: string; player_name: string; category: string }[]>([]);
  const [nowMs, setNowMs] = useState(Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);

  const loadSnapshot = useCallback(async () => {
    if (!sessionId || sessionId === 'demo') return;

    const { data: sData } = await supabase
      .from('auction_sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle();

    if (!sData) return;
    const s = sData as AuctionSessionRow;
    setSession(s);

    const [{ data: cData }, { data: tData }, { data: salesData }, { data: qData }] = await Promise.all([
      supabase.from('auction_configurations').select('*').eq('id', s.config_id).maybeSingle(),
      supabase.from('auction_teams').select('*').eq('tournament_id', s.tournament_id).order('name', { ascending: true }),
      supabase
        .from('auction_sales')
        .select('id, sold_price, sale_type, player:auction_players(full_name, primary_role), team:auction_teams(name, short_code)')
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
    ]);

    if (cData) setConfig(cData as AuctionConfigRow);
    if (tData) setTeams(tData as TeamRow[]);
    if (salesData) setRecentSales(salesData as unknown as RecentSaleItem[]);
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

    const poll = setInterval(loadSnapshot, 3000);
    const clock = setInterval(() => setNowMs(Date.now()), 250);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
      clearInterval(clock);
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

  const currency = config ? toEngineRules(config).currency : { code: 'INR' as const, symbol: '₹', notation: 'indian_cr_lakh' as const };
  const highestTeam = teams.find((t) => t.id === session?.current_highest_team_id) || null;
  const remainingSeconds =
    session?.status === 'paused' && session.timer_paused_remaining_ms !== null
      ? Math.ceil(session.timer_paused_remaining_ms / 1000)
      : session?.timer_expires_at
      ? Math.max(0, Math.ceil((new Date(session.timer_expires_at).getTime() - nowMs) / 1000))
      : 0;

  return (
    <div className="min-h-screen bg-[#0B1120] text-white p-4 sm:p-6 flex flex-col justify-between gap-4 select-none">
      {/* Top Broadcast Header */}
      <div className="bg-[#0284c7] border-4 border-black rounded-3xl px-6 py-3 shadow-[6px_6px_0px_#000] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="px-3 py-1 rounded-xl bg-rose-500 border-2 border-black font-comic text-sm uppercase animate-pulse">
            LIVE AUCTION
          </span>
          <h1 className="comic-title-3d text-2xl sm:text-4xl tracking-wider">
            {session?.title || 'PITCHPULSE PUBLIC VENUE DISPLAY'}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-4 py-1.5 rounded-2xl bg-[#FEF08A] text-slate-950 border-3 border-black font-mono font-black text-2xl">
            {remainingSeconds}s
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="comic-button px-4 py-2 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-xs uppercase"
          >
            {isFullscreen ? 'EXIT FULLSCREEN' : 'FULLSCREEN LED'}
          </button>
        </div>
      </div>

      {/* Center Stage: Current Player + Current Bid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1">
        <div className="lg:col-span-8 rounded-[2rem] bg-[#FEF08A] text-slate-950 border-4 border-black shadow-[8px_8px_0px_#000] p-6 flex flex-col justify-between">
          {currentReg && session ? (
            <div className="flex flex-col md:flex-row items-center gap-6 my-auto">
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

              <div className="flex-1 space-y-4 text-center md:text-left">
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                  <span className="px-3 py-1 rounded-xl bg-[#0284c7] text-white border-2 border-black font-comic text-sm">
                    {currentReg.category_name}
                  </span>
                  <span className="px-3 py-1 rounded-xl bg-white border-2 border-black font-comic text-sm uppercase">
                    {currentReg.player.player_origin}
                  </span>
                </div>

                <h2 className="font-comic text-4xl sm:text-6xl uppercase leading-none">
                  {currentReg.player.full_name}
                </h2>
                <p className="font-bebas text-xl sm:text-2xl text-slate-800 uppercase">
                  {currentReg.player.primary_role.replace('_', ' ')} • {currentReg.player.batting_style} BAT •{' '}
                  {currentReg.player.nationality}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="p-4 rounded-2xl bg-[#0f172a] text-white border-3 border-black">
                    <span className="block font-bebas text-sm text-cyan-300">CURRENT BID</span>
                    <span className="font-mono font-black text-3xl sm:text-4xl text-amber-300">
                      {session.bid_count > 0
                        ? formatAuctionCurrency(Number(session.current_bid_amount), currency)
                        : formatAuctionCurrency(Number(currentReg.base_price), currency)}
                    </span>
                    <span className="block font-bebas text-xs text-slate-400 mt-1">
                      {session.bid_count > 0 ? 'HIGHEST BID' : 'BASE PRICE'}
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#4ade80] text-slate-950 border-3 border-black">
                    <span className="block font-bebas text-sm text-slate-800">LEADING FRANCHISE</span>
                    <span className="font-comic text-2xl sm:text-3xl uppercase block truncate">
                      {highestTeam ? `${highestTeam.name}` : 'OPENING BID'}
                    </span>
                    <span className="block font-mono text-xs font-black">
                      {highestTeam ? highestTeam.short_code : 'AWAITING PADDLE'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="my-auto text-center space-y-2 py-12">
              <h2 className="font-comic text-4xl sm:text-5xl uppercase">
                {session ? 'AWAITING NEXT PLAYER ON STAGE' : 'PUBLIC VENUE DISPLAY READY'}
              </h2>
              <p className="font-bebas text-xl text-slate-700">
                {session
                  ? 'LIVE UPDATES STREAM AUTOMATICALLY WITHOUT REFRESHING.'
                  : 'LAUNCH AN AUCTION SESSION TO STREAM LIVE BIDDING TO THIS SCREEN.'}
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
                    <p className="font-comic text-sm truncate">{item.player?.full_name || 'Player'}</p>
                    <p className="font-bebas text-xs text-slate-600">
                      {item.team ? `${item.team.short_code} • ${item.team.name}` : item.sale_type.toUpperCase()}
                    </p>
                  </div>
                  <span className="font-mono font-black text-sm text-emerald-700 shrink-0">
                    {item.sold_price > 0 ? formatAuctionCurrency(Number(item.sold_price), currency) : item.sale_type.toUpperCase()}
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
                  className="px-3 py-1.5 rounded-xl bg-white border-2 border-black flex items-center justify-between text-xs"
                >
                  <span className="font-comic truncate">{q.player_name}</span>
                  <span className="font-bebas text-slate-700">{q.category}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Franchise Purse Ticker */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {teams.map((t) => (
          <div
            key={t.id}
            className={`p-2.5 rounded-2xl border-3 border-black text-slate-950 ${
              session?.current_highest_team_id === t.id ? 'bg-[#FEF08A] ring-4 ring-emerald-400' : 'bg-white'
            }`}
          >
            <p className="font-comic text-sm truncate">{t.short_code}</p>
            <p className="font-mono font-black text-xs text-emerald-700">
              {formatAuctionCurrency(Number(t.remaining_purse), currency)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
