'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { formatAuctionCurrency, type CurrencyConfig } from '@auction/engine';
import { rpcReversePlayerSale, type TeamRow } from '@/lib/auction-api';
import { supabase } from '@/lib/supabase';
import { ComicIcon } from './ComicIcons';

interface SquadMemberRow {
  id: string;
  team_id: string;
  player_id: string;
  player_sale_id: string | null;
  acquired_price: number;
  acquisition_type: string;
  category_name: string;
  is_overseas: boolean;
  player: {
    full_name: string;
    primary_role: string;
    nationality: string;
  } | null;
}

interface SquadsViewProps {
  tournamentId: string;
  teams: TeamRow[];
  currency: CurrencyConfig;
  onRefresh: () => Promise<void>;
}

export function SquadsView({ tournamentId, teams, currency, onRefresh }: SquadsViewProps) {
  const [squadRows, setSquadRows] = useState<SquadMemberRow[]>([]);
  const [reverseReason, setReverseReason] = useState('Auctioneer correction');
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadSquads = useCallback(async () => {
    if (!tournamentId) return;
    const { data, error: err } = await supabase
      .from('auction_squads')
      .select('id, team_id, player_id, player_sale_id, acquired_price, acquisition_type, category_name, is_overseas, player:auction_players(full_name, primary_role, nationality)')
      .eq('tournament_id', tournamentId)
      .order('acquired_price', { ascending: false });
    if (!err && data) {
      setSquadRows(data as unknown as SquadMemberRow[]);
    }
  }, [tournamentId]);

  useEffect(() => {
    loadSquads();
  }, [loadSquads]);

  const handleReverseSale = async (saleId: string) => {
    setError(null);
    setStatusMsg(null);
    try {
      await rpcReversePlayerSale(saleId, reverseReason, true);
      await loadSquads();
      await onRefresh();
      setStatusMsg('Sale reversed atomically: purse refunded, squad slot freed, player reopened.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Reversal failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="comic-card-lavender bg-[#e0e7ff] p-5 text-slate-950 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-[#FEF08A] border-2 border-black flex items-center justify-center shadow-[3px_3px_0px_#000]">
            <ComicIcon name="squads" size={26} />
          </span>
          <div>
            <h2 className="font-comic text-2xl uppercase">SQUADS, ROSTERS & SALE REVERSALS</h2>
            <p className="font-bebas text-sm text-slate-700">
              TEAM COMPOSITIONS • OVERSEAS TRACKING • AUTHORISED REVERSALS WITH AUDIT TRAIL
            </p>
          </div>
        </div>
        <input
          type="text"
          value={reverseReason}
          onChange={(e) => setReverseReason(e.target.value)}
          placeholder="Audit reason for any reversal..."
          className="px-3 py-1.5 rounded-xl bg-white border-2 border-black text-xs font-bold w-64"
        />
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-500 text-white border-2 border-black font-bold text-xs">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded-2xl bg-[#4ade80] text-slate-950 border-2 border-black font-bold text-xs">
          {statusMsg}
        </div>
      )}

      {teams.length === 0 ? (
        <div className="comic-card-blue bg-white dark:bg-slate-900 p-8 text-center text-slate-950 dark:text-white space-y-2">
          <p className="font-comic text-xl uppercase">NO FRANCHISE TEAMS CONFIGURED YET</p>
          <p className="font-bebas text-sm text-slate-600 dark:text-slate-400">
            ADD TEAMS IN &quot;TEAMS & FRANCHISES&quot; AND COMPLETE PLAYER SALES IN LIVE AUCTION TO POPULATE ROSTERS.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {teams.map((team) => {
          const players = squadRows.filter((s) => s.team_id === team.id);
          const osCount = players.filter((p) => p.is_overseas).length;
          return (
            <div
              key={team.id}
              className="comic-card-blue bg-white dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3"
            >
              <div className="flex items-center justify-between border-b-2 border-black dark:border-slate-700 pb-2">
                <div>
                  <h3 className="font-comic text-xl uppercase">
                    {team.name} ({team.short_code})
                  </h3>
                  <p className="font-bebas text-xs text-slate-600 dark:text-slate-400">
                    SQUAD: {players.length}/{team.max_squad_size} • OVERSEAS: {osCount}/{team.max_overseas} • LEFT:{' '}
                    {formatAuctionCurrency(Number(team.remaining_purse), currency)}
                  </p>
                </div>
              </div>

              {players.length === 0 ? (
                <p className="font-bebas text-xs text-slate-500 py-4 text-center">
                  NO PLAYERS ACQUIRED YET.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                  {players.map((p) => (
                    <div
                      key={p.id}
                      className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-black/30 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-comic text-sm truncate">
                          {p.player?.full_name || 'Player'}{' '}
                          {p.is_overseas && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-300 text-slate-950 text-[9px] border border-black">
                              OS
                            </span>
                          )}
                        </p>
                        <p className="font-bebas text-[11px] text-slate-600 dark:text-slate-400">
                          {p.player?.primary_role?.replace('_', ' ')} • {p.category_name} • {p.acquisition_type.toUpperCase()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                          {formatAuctionCurrency(Number(p.acquired_price), currency)}
                        </span>
                        {p.player_sale_id && (
                          <button
                            type="button"
                            onClick={() => handleReverseSale(p.player_sale_id!)}
                            className="comic-button px-2 py-0.5 rounded-lg bg-rose-500 text-white font-comic text-[10px]"
                          >
                            REVERSE
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        </div>
      )}
    </div>
  );
}
