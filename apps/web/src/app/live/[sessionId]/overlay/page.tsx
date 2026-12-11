'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { formatAuctionCurrency } from '@auction/engine';
import {
  toEngineRules,
  type AuctionConfigRow,
  type AuctionSessionRow,
  type RegistrationWithPlayer,
  type TeamRow,
} from '@/lib/auction-api';

/**
 * Transparent / Chroma-Key Broadcast Overlay Route for OBS Studio, vMix, and YouTube Live Streams.
 */
export default function StreamOverlayPage() {
  const params = useParams();
  const sessionId = (params?.sessionId as string) || '';

  const [session, setSession] = useState<AuctionSessionRow | null>(null);
  const [config, setConfig] = useState<AuctionConfigRow | null>(null);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [currentReg, setCurrentReg] = useState<RegistrationWithPlayer | null>(null);

  const loadOverlay = useCallback(async () => {
    if (!sessionId || sessionId === 'demo') return;
    const { data: sData } = await supabase
      .from('auction_sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle();
    if (!sData) return;
    const s = sData as AuctionSessionRow;
    setSession(s);

    const [{ data: cData }, { data: tData }] = await Promise.all([
      supabase.from('auction_configurations').select('*').eq('id', s.config_id).maybeSingle(),
      supabase.from('auction_teams').select('*').eq('tournament_id', s.tournament_id),
    ]);
    if (cData) setConfig(cData as AuctionConfigRow);
    if (tData) setTeams(tData as TeamRow[]);

    if (s.current_registration_id) {
      const { data: rData } = await supabase
        .from('auction_player_registrations')
        .select('*, player:auction_players(*)')
        .eq('id', s.current_registration_id)
        .maybeSingle();
      setCurrentReg((rData as unknown as RegistrationWithPlayer) || null);
    } else {
      setCurrentReg(null);
    }
  }, [sessionId]);

  useEffect(() => {
    loadOverlay();
    if (!sessionId || sessionId === 'demo') return;
    const ch = supabase
      .channel(`obs_overlay_${sessionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_sessions', filter: `id=eq.${sessionId}` },
        () => loadOverlay()
      )
      .subscribe();
    const poll = setInterval(loadOverlay, 3000);
    return () => {
      supabase.removeChannel(ch);
      clearInterval(poll);
    };
  }, [sessionId, loadOverlay]);

  const currency = config
    ? toEngineRules(config).currency
    : { code: 'INR' as const, symbol: '₹', notation: 'indian_cr_lakh' as const };
  const highestTeam = teams.find((t) => t.id === session?.current_highest_team_id) || null;

  return (
    <div className="min-h-screen bg-transparent p-6 flex items-end justify-center">
      {currentReg && session ? (
        <div className="w-full max-w-4xl bg-[#0f172a]/95 border-4 border-black rounded-3xl p-4 shadow-[8px_8px_0px_#000] text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {currentReg.player.photo_url ? (
              <img
                src={currentReg.player.photo_url}
                alt={currentReg.player.full_name}
                className="w-20 h-20 rounded-2xl border-2 border-black object-cover bg-white shrink-0"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl border-2 border-black bg-[#22d3ee] text-slate-950 flex items-center justify-center font-comic text-2xl shrink-0">
                {currentReg.player.full_name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <span className="px-2 py-0.5 rounded bg-[#FEF08A] text-slate-950 font-comic text-[10px] border border-black">
                {currentReg.category_name} • {currentReg.player.primary_role.replace('_', ' ').toUpperCase()}
              </span>
              <h2 className="font-comic text-3xl text-amber-300 truncate mt-1">
                {currentReg.player.full_name}
              </h2>
              <p className="font-bebas text-sm text-cyan-300">
                BASE: {formatAuctionCurrency(Number(currentReg.base_price), currency)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="px-4 py-2 rounded-2xl bg-[#0284c7] border-2 border-black text-right">
              <span className="block font-bebas text-[11px] text-cyan-100">CURRENT BID</span>
              <span className="font-mono font-black text-2xl text-amber-300">
                {session.bid_count > 0
                  ? formatAuctionCurrency(Number(session.current_bid_amount), currency)
                  : 'OPEN'}
              </span>
            </div>
            <div className="px-4 py-2 rounded-2xl bg-[#4ade80] text-slate-950 border-2 border-black min-w-[120px] text-center">
              <span className="block font-bebas text-[11px]">LEADING TEAM</span>
              <span className="font-comic text-xl">
                {highestTeam ? highestTeam.short_code : '—'}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="px-5 py-2.5 rounded-2xl bg-[#0f172a]/90 border-2 border-black text-amber-300 font-comic text-sm">
          PITCHPULSE STREAM OVERLAY • WAITING FOR ACTIVE LOT
        </div>
      )}
    </div>
  );
}
