'use client';

import React, { useState } from 'react';
import { formatAuctionCurrency, type CurrencyConfig } from '@auction/engine';
import type { PlayerCategoryRow } from '@/lib/auction-api';
import { supabase } from '@/lib/supabase';

interface CategoryManagerProps {
  tournamentId: string;
  categories: PlayerCategoryRow[];
  currency: CurrencyConfig;
  userEmail?: string | null;
  onEnsureTournament?: () => Promise<{ orgId: string; trnId: string }>;
  onCategoryCreated?: (catName: string, basePrice: number) => void;
  onRefresh: () => Promise<void>;
  compact?: boolean;
}

const PRESET_COLORS = [
  '#fde047',
  '#67e8f9',
  '#86efac',
  '#fdba74',
  '#f9a8d4',
  '#c4b5fd',
  '#fca5a5',
];

export function CategoryManager({
  tournamentId,
  categories,
  currency,
  userEmail,
  onEnsureTournament,
  onCategoryCreated,
  onRefresh,
  compact = false,
}: CategoryManagerProps) {
  const [catName, setCatName] = useState('');
  const [catBasePrice, setCatBasePrice] = useState('2000000');
  const [catColor, setCatColor] = useState('#fde047');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = catName.trim();
    if (!trimmed) return;
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      let targetTrnId = tournamentId;
      if (!targetTrnId) {
        if (onEnsureTournament) {
          const bootstrapped = await onEnsureTournament();
          targetTrnId = bootstrapped.trnId;
        } else {
          throw new Error('Select or initialize a tournament first.');
        }
      }

      const duplicate = categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
      if (duplicate) {
        throw new Error(`Category "${duplicate.name}" already exists.`);
      }

      const parsedPrice = Math.max(0, Number(catBasePrice) || 0);
      const { error: catErr } = await supabase.from('auction_player_categories').insert({
        tournament_id: targetTrnId,
        name: trimmed,
        sort_order: categories.length + 1,
        default_base_price: parsedPrice,
        badge_color: catColor,
      });
      if (catErr) throw new Error(catErr.message);

      setCatName('');
      await onRefresh();
      onCategoryCreated?.(trimmed, parsedPrice);
      setStatus(`Added category "${trimmed}" (${formatAuctionCurrency(parsedPrice, currency)}).`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add category');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (cat: PlayerCategoryRow) => {
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      const { error: delErr } = await supabase
        .from('auction_player_categories')
        .delete()
        .eq('id', cat.id);
      if (delErr) throw new Error(delErr.message);
      await onRefresh();
      setStatus(`Removed category "${cat.name}".`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete category');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border-2 border-black ${
        compact ? 'bg-white/95 dark:bg-slate-800 p-3.5' : 'bg-[#86efac] dark:bg-slate-900 p-5 shadow-[4px_4px_0px_#000]'
      } text-slate-950 dark:text-white space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-black/20 dark:border-slate-700 pb-2">
        <div>
          <h3 className="font-comic text-sm sm:text-base uppercase">
            PLAYER CATEGORIES & DEFAULT BASE PRICES ({categories.length})
          </h3>
          <p className="font-bebas text-[11px] text-slate-700 dark:text-slate-300">
            CREATE CUSTOM TIERS LIKE ICON, PLATINUM, GOLD, U-19 OR EMERGING
          </p>
        </div>
      </div>

      {error && (
        <div className="p-2 rounded-xl bg-rose-500 text-white border border-black text-xs font-bold">
          {error}
        </div>
      )}
      {status && (
        <div className="p-2 rounded-xl bg-[#FEF08A] text-slate-950 border border-black text-xs font-bold">
          {status}
        </div>
      )}

      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="px-2.5 py-1.5 rounded-xl border-2 border-black shadow-[2px_2px_0px_#000] text-slate-950 flex items-center gap-2"
              style={{ backgroundColor: cat.badge_color || '#FEF08A' }}
            >
              <div>
                <p className="font-comic text-xs leading-none">{cat.name}</p>
                <p className="font-mono text-[10px] font-black mt-0.5">
                  {formatAuctionCurrency(Number(cat.default_base_price), currency)}
                </p>
              </div>
              {categories.length > 1 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteCategory(cat)}
                  title={`Remove ${cat.name}`}
                  className="w-5 h-5 rounded-md bg-white/80 hover:bg-rose-500 hover:text-white border border-black font-comic text-[10px] leading-none flex items-center justify-center"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleAddCategory} className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          required
          value={catName}
          onChange={(e) => setCatName(e.target.value)}
          placeholder="New Category (e.g. Icon, Platinum, U-19)"
          className="flex-1 min-w-[160px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border-2 border-black text-xs font-bold"
        />
        <input
          type="number"
          required
          min={0}
          value={catBasePrice}
          onChange={(e) => setCatBasePrice(e.target.value)}
          placeholder="Base Price"
          title={`Default Base Price (${currency.symbol})`}
          className="w-28 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border-2 border-black text-xs font-mono font-bold"
        />
        <div className="flex items-center gap-1">
          {PRESET_COLORS.slice(0, 4).map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => setCatColor(hex)}
              className={`w-6 h-6 rounded-lg border-2 border-black ${
                catColor === hex ? 'ring-2 ring-sky-600 scale-110' : ''
              }`}
              style={{ backgroundColor: hex }}
              aria-label={`Color ${hex}`}
            />
          ))}
          <input
            type="color"
            value={catColor}
            onChange={(e) => setCatColor(e.target.value)}
            className="w-8 h-7 rounded-lg bg-white border-2 border-black p-0.5 cursor-pointer"
            title="Custom badge color"
          />
        </div>
        <button
          type="submit"
          disabled={busy || (!tournamentId && !userEmail && !onEnsureTournament)}
          className="comic-button px-3.5 py-1.5 rounded-xl bg-[#FEF08A] hover:bg-yellow-200 text-slate-950 font-comic text-xs uppercase"
        >
          {busy ? 'ADDING...' : '+ ADD CATEGORY'}
        </button>
      </form>
    </div>
  );
}
