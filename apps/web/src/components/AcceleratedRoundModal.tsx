'use client';

import React, { useState, useMemo } from 'react';
import { formatAuctionCurrency, type CurrencyConfig } from '@auction/engine';
import type { RegistrationWithPlayer, AuctionSessionRow, TeamRow } from '@/lib/auction-api';
import { rpcPlaceBid, rpcActivateNextPlayer, rpcFinalizePlayerSale } from '@/lib/auction-api';
import { supabase } from '@/lib/supabase';

interface AcceleratedRoundModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: AuctionSessionRow;
  registrations: RegistrationWithPlayer[];
  teams: TeamRow[];
  currency: CurrencyConfig;
  onLaunched: () => Promise<void>;
}

export function AcceleratedRoundModal({
  isOpen,
  onClose,
  session,
  registrations,
  teams,
  currency,
  onLaunched,
}: AcceleratedRoundModalProps) {
  const candidates = useMemo(
    () => registrations.filter((r) => r.status === 'unsold' || r.status === 'upcoming'),
    [registrations]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [blitzSeconds, setBlitzSeconds] = useState('10');
  const [mode, setMode] = useState<'blitz_queue' | 'sealed_tiebreaker'>('blitz_queue');
  const [tieRegId, setTieRegId] = useState<string>('');
  const [sealedBids, setSealedBids] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleCandidate = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleLaunchBlitzQueue = async () => {
    if (selectedIds.length === 0) {
      setError('Select at least one player for the Accelerated Round.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const nextRound = session.round_number + 1;
      await supabase
        .from('auction_player_registrations')
        .update({ status: 'reopened' })
        .in('id', selectedIds);

      await supabase.from('auction_player_queue').insert(
        selectedIds.map((regId, idx) => ({
          session_id: session.id,
          registration_id: regId,
          order_index: idx + 1,
          round_number: nextRound,
          state: 'queued',
        }))
      );

      await supabase
        .from('auction_configurations')
        .update({
          timer_seconds: Math.max(5, Number(blitzSeconds) || 10),
          reset_on_bid_seconds: Math.max(3, Math.min(15, Number(blitzSeconds) || 10)),
        })
        .eq('id', session.config_id);

      await supabase
        .from('auction_sessions')
        .update({ round_number: nextRound })
        .eq('id', session.id);

      await onLaunched();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to start accelerated round');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveSealedTiebreaker = async () => {
    const targetReg = candidates.find((c) => c.id === tieRegId) || candidates[0];
    if (!targetReg) {
      setError('Select a player for sealed-bid resolution.');
      return;
    }
    const entries = Object.entries(sealedBids)
      .map(([teamId, raw]) => ({ teamId, amount: Number(raw) || 0 }))
      .filter((e) => e.amount >= Number(targetReg.base_price))
      .sort((a, b) => b.amount - a.amount);

    if (entries.length === 0) {
      setError('Enter at least one valid sealed bid >= player base price.');
      return;
    }

    const winner = entries[0];
    setBusy(true);
    setError(null);
    try {
      await rpcActivateNextPlayer(session.id, targetReg.id);
      await rpcPlaceBid({
        sessionId: session.id,
        teamId: winner.teamId,
        amount: winner.amount,
        source: 'auctioneer',
      });
      await rpcFinalizePlayerSale(session.id, 'sold');
      await onLaunched();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sealed tiebreaker settlement failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75">
      <div className="bg-[#FEF08A] dark:bg-slate-900 border-t-3 sm:border-3 border-black rounded-t-3xl sm:rounded-3xl w-full max-w-2xl p-5 shadow-[8px_8px_0px_#000] space-y-4 text-slate-950 dark:text-white max-h-[90dvh] overflow-y-auto safe-bottom">
        <div className="flex items-center justify-between border-b-2 border-black pb-2.5">
          <div>
            <h3 className="font-comic text-xl uppercase">ACCELERATED & TIEBREAKER ROUND</h3>
            <p className="font-bebas text-xs text-slate-700 dark:text-slate-300">
              FAST-TRACK UNSOLD LOTS • SILENT SEALED-BID TIEBREAKER
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border-2 border-black font-comic"
          >
            ✕
          </button>
        </div>

        <div className="flex bg-white dark:bg-slate-800 border-2 border-black rounded-xl p-1 text-xs font-comic">
          <button
            type="button"
            onClick={() => setMode('blitz_queue')}
            className={`flex-1 py-1.5 rounded-lg ${
              mode === 'blitz_queue' ? 'bg-[#0284c7] text-white' : ''
            }`}
          >
            ACCELERATED BLITZ QUEUE
          </button>
          <button
            type="button"
            onClick={() => setMode('sealed_tiebreaker')}
            className={`flex-1 py-1.5 rounded-lg ${
              mode === 'sealed_tiebreaker' ? 'bg-[#0284c7] text-white' : ''
            }`}
          >
            SILENT SEALED TIEBREAKER
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-500 text-white border-2 border-black text-xs font-bold">
            {error}
          </div>
        )}

        {mode === 'blitz_queue' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="font-bebas text-xs uppercase">Blitz Clock (Seconds):</label>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={blitzSeconds}
                  onChange={(e) => setBlitzSeconds(e.target.value)}
                  className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      candidates.filter((c) => c.status === 'unsold').map((c) => c.id)
                    )
                  }
                  className="comic-button px-2.5 py-1 rounded-lg bg-cyan-200 text-slate-950 font-comic text-[11px]"
                >
                  SELECT ALL UNSOLD
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(candidates.map((c) => c.id))}
                  className="comic-button px-2.5 py-1 rounded-lg bg-white text-slate-950 font-comic text-[11px]"
                >
                  SELECT ALL
                </button>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto space-y-1.5 bg-white dark:bg-slate-800 p-2.5 rounded-2xl border-2 border-black">
              {candidates.length === 0 ? (
                <p className="font-bebas text-sm text-center py-4 text-slate-500">
                  NO UNSOLD OR UPCOMING PLAYERS REMAINING.
                </p>
              ) : (
                candidates.map((c) => (
                  <label
                    key={c.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl border border-black/20 hover:bg-amber-50 dark:hover:bg-slate-700 cursor-pointer text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(c.id)}
                        onChange={() => toggleCandidate(c.id)}
                      />
                      <span className="font-comic">{c.player.full_name}</span>
                      <span className="font-bebas text-slate-500 uppercase">({c.status})</span>
                    </div>
                    <span className="font-mono font-bold">
                      {formatAuctionCurrency(Number(c.base_price), currency)}
                    </span>
                  </label>
                ))
              )}
            </div>

            <button
              type="button"
              disabled={busy || selectedIds.length === 0}
              onClick={handleLaunchBlitzQueue}
              className="comic-button w-full py-2.5 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-sm uppercase"
            >
              {busy ? 'LAUNCHING...' : `LAUNCH ACCELERATED ROUND (${selectedIds.length} PLAYERS)`}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">
                Select Player for Silent Sealed-Bid Resolution
              </label>
              <select
                value={tieRegId || candidates[0]?.id || ''}
                onChange={(e) => setTieRegId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.player.full_name} (Base: {formatAuctionCurrency(Number(c.base_price), currency)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
              {teams.map((t) => (
                <div
                  key={t.id}
                  className="p-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-comic">{t.short_code}</span>
                  <input
                    type="number"
                    placeholder="Sealed bid..."
                    value={sealedBids[t.id] || ''}
                    onChange={(e) =>
                      setSealedBids((prev) => ({ ...prev, [t.id]: e.target.value }))
                    }
                    className="w-32 px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-black font-mono text-xs"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={busy || candidates.length === 0 || Boolean(session.current_registration_id)}
              onClick={handleResolveSealedTiebreaker}
              className="comic-button w-full py-2.5 rounded-xl bg-rose-500 text-white font-comic text-sm uppercase"
            >
              {session.current_registration_id
                ? 'CLEAR CURRENT BLOCK PLAYER FIRST'
                : 'AWARD TO HIGHEST SEALED BID'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
