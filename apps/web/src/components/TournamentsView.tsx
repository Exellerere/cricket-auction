'use client';

import React, { useState } from 'react';
import {
  createTournament,
  uploadAuctionMedia,
  type OrganisationRow,
  type TournamentRow,
  type PlayerCategoryRow,
} from '@/lib/auction-api';
import { supabase } from '@/lib/supabase';
import { formatAuctionCurrency, type CurrencyConfig } from '@auction/engine';
import { ComicIcon } from './ComicIcons';

interface TournamentsViewProps {
  activeOrg: OrganisationRow | null;
  tournaments: TournamentRow[];
  activeTournamentId: string;
  categories: PlayerCategoryRow[];
  currency: CurrencyConfig;
  onSelectTournament: (tournamentId: string) => void;
  onRefresh: () => Promise<void>;
}

export function TournamentsView({
  activeOrg,
  tournaments,
  activeTournamentId,
  categories,
  currency,
  onSelectTournament,
  onRefresh,
}: TournamentsViewProps) {
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [city, setCity] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [description, setDescription] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Custom Category Creator
  const [catName, setCatName] = useState('');
  const [catBasePrice, setCatBasePrice] = useState('2000000');
  const [catColor, setCatColor] = useState('#fde047');

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) {
      setError('Select or create an Organisation first.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let logoUrl: string | undefined;
      if (logoFile) {
        logoUrl = await uploadAuctionMedia('auction-tournament-logos', activeOrg.id, logoFile);
      }
      const created = await createTournament({
        org_id: activeOrg.id,
        name,
        venue,
        city,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        description,
        logo_url: logoUrl,
      });
      setName('');
      setVenue('');
      setCity('');
      setStartDate('');
      setEndDate('');
      setDescription('');
      setLogoFile(null);
      await onRefresh();
      onSelectTournament(created.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create tournament');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTournamentId || !catName.trim()) return;
    setError(null);
    try {
      const { error: catErr } = await supabase.from('auction_player_categories').insert({
        tournament_id: activeTournamentId,
        name: catName.trim(),
        sort_order: categories.length + 1,
        default_base_price: Math.max(0, Number(catBasePrice) || 0),
        badge_color: catColor,
      });
      if (catErr) throw new Error(catErr.message);
      setCatName('');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add category');
    }
  };

  return (
    <div className="space-y-6">
      <div className="comic-card-blue bg-[#0284c7] comic-halftone-blue p-5 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-[#FEF08A] text-slate-950 border-2 border-black flex items-center justify-center shadow-[3px_3px_0px_#000]">
            <ComicIcon name="tournaments" size={26} />
          </span>
          <div>
            <h2 className="font-comic text-2xl uppercase">TOURNAMENTS & CATEGORIES</h2>
            <p className="font-bebas text-sm text-cyan-100">
              INDEPENDENT AUCTION CONFIGURATIONS • CUSTOM BASE PRICES • VENUES
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-500 text-white border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreateTournament}
          className="lg:col-span-5 comic-card-yellow bg-[#FEF08A] dark:bg-slate-900 comic-halftone-yellow dark:bg-none p-5 text-slate-950 dark:text-white space-y-3"
        >
          <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
            + CREATE TOURNAMENT
          </h3>

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Tournament Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Metro Premier T20 Season 4"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-sm font-bold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Venue</label>
              <input
                type="text"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="Wankhede / Convention Hall"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Mumbai"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
            />
          </div>

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Tournament Logo</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
              className="w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-2 file:border-black file:bg-cyan-200 file:font-comic"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !activeOrg}
            className="comic-button w-full py-2.5 rounded-xl bg-[#4ade80] hover:bg-emerald-400 text-slate-950 font-comic text-sm uppercase"
          >
            {saving ? 'CREATING...' : '+ CREATE TOURNAMENT'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-5">
          {/* Tournaments Table */}
          <div className="comic-card-cyan bg-white dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
            <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
              TOURNAMENTS ({tournaments.length})
            </h3>
            {tournaments.length === 0 ? (
              <p className="font-bebas text-sm text-slate-600 dark:text-slate-400 text-center py-6">
                NO TOURNAMENTS FOUND IN THIS ORGANISATION.
              </p>
            ) : (
              <div className="space-y-2">
                {tournaments.map((t) => {
                  const isActive = t.id === activeTournamentId;
                  return (
                    <div
                      key={t.id}
                      onClick={() => onSelectTournament(t.id)}
                      className={`p-3 rounded-2xl border-2 border-black cursor-pointer flex items-center justify-between gap-3 ${
                        isActive
                          ? 'bg-[#FEF08A] text-slate-950 shadow-[3px_3px_0px_#000]'
                          : 'bg-slate-50 dark:bg-slate-800 hover:bg-cyan-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-comic text-base truncate">{t.name}</p>
                        <p className="font-bebas text-xs text-slate-600 dark:text-slate-400">
                          {t.venue || 'Main Venue'} {t.city ? `• ${t.city}` : ''} • STATUS: {t.status.toUpperCase()}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-xl border-2 border-black font-comic text-[11px] shrink-0 ${
                          isActive ? 'bg-[#0284c7] text-white' : 'bg-white text-slate-950'
                        }`}
                      >
                        {isActive ? 'SELECTED' : 'SELECT'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Custom Player Categories */}
          {activeTournamentId && (
            <div className="comic-card-green bg-[#86efac] dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
              <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
                CUSTOM PLAYER CATEGORIES & BASE PRICES
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="p-2.5 rounded-xl border-2 border-black shadow-[2px_2px_0px_#000] text-slate-950"
                    style={{ backgroundColor: cat.badge_color || '#FEF08A' }}
                  >
                    <p className="font-comic text-sm truncate">{cat.name}</p>
                    <p className="font-mono text-xs font-black">
                      {formatAuctionCurrency(Number(cat.default_base_price), currency)}
                    </p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddCategory} className="flex flex-wrap gap-2 pt-2">
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Category (e.g. Icon)"
                  className="flex-1 min-w-[130px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
                />
                <input
                  type="number"
                  required
                  min={0}
                  value={catBasePrice}
                  onChange={(e) => setCatBasePrice(e.target.value)}
                  placeholder="Base Price"
                  className="w-32 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
                />
                <input
                  type="color"
                  value={catColor}
                  onChange={(e) => setCatColor(e.target.value)}
                  className="w-11 h-9 rounded-xl bg-white border-2 border-black p-0.5"
                />
                <button
                  type="submit"
                  className="comic-button px-4 py-1.5 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs"
                >
                  + ADD CATEGORY
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
