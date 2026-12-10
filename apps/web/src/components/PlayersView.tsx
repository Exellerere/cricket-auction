'use client';

import React, { useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  createAndRegisterPlayer,
  uploadAuctionMedia,
  rpcRetainPlayer,
  buildDuplicateFingerprint,
  type OrganisationRow,
  type PlayerCategoryRow,
  type RegistrationWithPlayer,
  type TeamRow,
} from '@/lib/auction-api';
import { supabase } from '@/lib/supabase';
import { formatAuctionCurrency, type CurrencyConfig } from '@auction/engine';
import { ComicIcon } from './ComicIcons';

interface PlayersViewProps {
  activeOrg: OrganisationRow | null;
  tournamentId: string;
  categories: PlayerCategoryRow[];
  registrations: RegistrationWithPlayer[];
  teams: TeamRow[];
  currency: CurrencyConfig;
  searchQuery: string;
  onRefresh: () => Promise<void>;
}

export function PlayersView({
  activeOrg,
  tournamentId,
  categories,
  registrations,
  teams,
  currency,
  searchQuery,
  onRefresh,
}: PlayersViewProps) {
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('24');
  const [nationality, setNationality] = useState('India');
  const [battingStyle, setBattingStyle] = useState<'right' | 'left'>('right');
  const [bowlingStyle, setBowlingStyle] = useState('fast_medium');
  const [primaryRole, setPrimaryRole] = useState<'batsman' | 'bowler' | 'all_rounder' | 'wicketkeeper'>('batsman');
  const [isWk, setIsWk] = useState(false);
  const [origin, setOrigin] = useState<'domestic' | 'overseas'>('domestic');
  const [categoryName, setCategoryName] = useState(categories[0]?.name || 'Marquee');
  const [basePrice, setBasePrice] = useState('2000000');
  const [previousTeams, setPreviousTeams] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [previewPlayer, setPreviewPlayer] = useState<RegistrationWithPlayer | null>(null);
  const [retainTeamId, setRetainTeamId] = useState<string>(teams[0]?.id || '');
  const [retainPrice, setRetainPrice] = useState<string>('5000000');

  const [saving, setSaving] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const duplicateWarning = useMemo(() => {
    if (!fullName.trim()) return false;
    const fp = buildDuplicateFingerprint(fullName, nationality, Number(age) || null);
    return registrations.some((r) => r.player.duplicate_fingerprint === fp);
  }, [fullName, nationality, age, registrations]);

  const filteredRegistrations = useMemo(() => {
    return registrations.filter((r) => {
      if (roleFilter !== 'all' && r.player.primary_role !== roleFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        r.player.full_name.toLowerCase().includes(q) ||
        r.player.nationality.toLowerCase().includes(q) ||
        r.category_name.toLowerCase().includes(q)
      );
    });
  }, [registrations, roleFilter, statusFilter, searchQuery]);

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !tournamentId) return;
    setSaving(true);
    setError(null);
    setBulkStatus(null);
    try {
      let photoUrl: string | undefined;
      if (photoFile) {
        photoUrl = await uploadAuctionMedia('auction-player-photos', activeOrg.id, photoFile);
      }
      const matchedCat = categories.find((c) => c.name === categoryName);
      await createAndRegisterPlayer({
        org_id: activeOrg.id,
        tournament_id: tournamentId,
        full_name: fullName,
        age: age ? Number(age) : null,
        nationality,
        batting_style: battingStyle,
        bowling_style: bowlingStyle,
        primary_role: primaryRole,
        is_wicketkeeper: isWk || primaryRole === 'wicketkeeper',
        player_origin: origin,
        photo_url: photoUrl,
        category_id: matchedCat?.id || null,
        category_name: categoryName || 'Standard',
        base_price: Math.max(0, Number(basePrice) || 0),
        previous_teams: previousTeams
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setFullName('');
      setPreviousTeams('');
      setPhotoFile(null);
      await onRefresh();
      setBulkStatus('Player registered to tournament pool!');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to register player');
    } finally {
      setSaving(false);
    }
  };

  // Real CSV / Excel Bulk Import via xlsx
  const handleBulkFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeOrg || !tournamentId) return;
    setSaving(true);
    setError(null);
    setBulkStatus('Parsing spreadsheet...');
    try {
      const buf = await file.arrayBuffer();
      const workbook = XLSX.read(buf, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

      let imported = 0;
      let skippedDupes = 0;
      const existingFps = new Set(registrations.map((r) => r.player.duplicate_fingerprint).filter(Boolean));

      for (const row of rows) {
        const nameVal = String(row.full_name || row.Name || row.name || row.player_name || '').trim();
        if (!nameVal) continue;
        const natVal = String(row.nationality || row.Nationality || row.country || 'India').trim();
        const ageNum = row.age || row.Age ? Number(row.age || row.Age) : null;
        const fp = buildDuplicateFingerprint(nameVal, natVal, ageNum);
        if (existingFps.has(fp)) {
          skippedDupes++;
          continue;
        }
        existingFps.add(fp);

        const roleRaw = String(row.primary_role || row.Role || row.role || 'batsman').toLowerCase();
        const primary_role: 'batsman' | 'bowler' | 'all_rounder' | 'wicketkeeper' = roleRaw.includes('keep')
          ? 'wicketkeeper'
          : roleRaw.includes('all')
          ? 'all_rounder'
          : roleRaw.includes('bowl')
          ? 'bowler'
          : 'batsman';

        const catVal = String(row.category || row.Category || categories[0]?.name || 'Standard').trim();
        const matchedCat = categories.find((c) => c.name.toLowerCase() === catVal.toLowerCase());
        const priceVal = Number(row.base_price || row.BasePrice || matchedCat?.default_base_price || 2000000);
        const originVal =
          String(row.origin || row.Origin || '').toLowerCase() === 'overseas' ||
          (natVal.toLowerCase() !== 'india' && String(row.origin || '').toLowerCase() !== 'domestic')
            ? 'overseas'
            : 'domestic';

        await createAndRegisterPlayer({
          org_id: activeOrg.id,
          tournament_id: tournamentId,
          full_name: nameVal,
          age: ageNum,
          nationality: natVal,
          batting_style: String(row.batting_style || 'right').toLowerCase().includes('left') ? 'left' : 'right',
          bowling_style: String(row.bowling_style || 'medium'),
          primary_role,
          is_wicketkeeper: primary_role === 'wicketkeeper' || Boolean(row.is_wicketkeeper),
          player_origin: originVal,
          category_id: matchedCat?.id || null,
          category_name: matchedCat?.name || catVal,
          base_price: Number.isFinite(priceVal) ? priceVal : 2000000,
        });
        imported++;
      }

      await onRefresh();
      setBulkStatus(`Bulk import complete: ${imported} added, ${skippedDupes} duplicates skipped.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bulk import failed');
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  };

  // Bulk Photo Upload matching filenames (e.g. "virat_sharma.png" -> "Virat Sharma")
  const handleBulkPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !activeOrg) return;
    setSaving(true);
    setError(null);
    let matched = 0;
    try {
      for (const file of files) {
        const stem = file.name
          .replace(/\.[^.]+$/, '')
          .toLowerCase()
          .replace(/[_-]+/g, ' ')
          .trim();
        const target = registrations.find(
          (r) => r.player.full_name.toLowerCase().replace(/\s+/g, ' ').trim() === stem
        );
        if (!target) continue;
        const url = await uploadAuctionMedia('auction-player-photos', activeOrg.id, file);
        await supabase.from('auction_players').update({ photo_url: url }).eq('id', target.player_id);
        matched++;
      }
      await onRefresh();
      setBulkStatus(`Uploaded and matched ${matched} of ${files.length} player photographs.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bulk photo upload failed');
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  };

  const handleDeleteRegistration = async (regId: string) => {
    setError(null);
    const { error: delErr } = await supabase.from('auction_player_registrations').delete().eq('id', regId);
    if (delErr) setError(delErr.message);
    else await onRefresh();
  };

  const handleRetain = async (regId: string) => {
    if (!retainTeamId) return;
    setError(null);
    try {
      await rpcRetainPlayer(tournamentId, regId, retainTeamId, Number(retainPrice) || 0);
      setPreviewPlayer(null);
      await onRefresh();
      setBulkStatus('Player retained and purse updated atomically.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Retention failed');
    }
  };

  const downloadSampleTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        full_name: 'Aarav Patel',
        age: 23,
        nationality: 'India',
        batting_style: 'right',
        bowling_style: 'fast_medium',
        primary_role: 'batsman',
        origin: 'domestic',
        category: 'Marquee',
        base_price: 10000000,
      },
      {
        full_name: 'Liam Carter',
        age: 27,
        nationality: 'Australia',
        batting_style: 'left',
        bowling_style: 'fast',
        primary_role: 'all_rounder',
        origin: 'overseas',
        category: 'Category A',
        base_price: 5000000,
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Players');
    XLSX.writeFile(wb, 'auction-players-template.xlsx');
  };

  return (
    <div className="space-y-6">
      <div className="comic-card-green bg-[#86efac] comic-halftone-green p-5 text-slate-950 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-[#FEF08A] border-2 border-black flex items-center justify-center shadow-[3px_3px_0px_#000]">
            <ComicIcon name="players" size={26} />
          </span>
          <div>
            <h2 className="font-comic text-2xl uppercase">PLAYER DATABASE & BULK IMPORT</h2>
            <p className="font-bebas text-sm text-slate-800">
              CSV / EXCEL IMPORT • BULK PHOTOS • DUPLICATE DETECTION • RETENTIONS
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadSampleTemplate}
            className="comic-button px-3 py-2 rounded-xl bg-white text-slate-950 font-comic text-xs"
          >
            SAMPLE XLSX TEMPLATE
          </button>
          <label className="comic-button px-3 py-2 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs cursor-pointer flex items-center gap-1.5">
            <ComicIcon name="upload" size={14} />
            <span>BULK CSV / XLSX</span>
            <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleBulkFileImport} />
          </label>
          <label className="comic-button px-3 py-2 rounded-xl bg-[#67e8f9] text-slate-950 font-comic text-xs cursor-pointer flex items-center gap-1.5">
            <ComicIcon name="upload" size={14} />
            <span>BULK PHOTOS</span>
            <input type="file" accept="image/*" multiple className="hidden" onChange={handleBulkPhotos} />
          </label>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-500 text-white border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {error}
        </div>
      )}
      {bulkStatus && (
        <div className="p-3 rounded-2xl bg-[#FEF08A] text-slate-950 border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {bulkStatus}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Add Single Player */}
        <form
          onSubmit={handleAddPlayer}
          className="lg:col-span-4 comic-card-yellow bg-[#FEF08A] dark:bg-slate-900 comic-halftone-yellow dark:bg-none p-5 text-slate-950 dark:text-white space-y-3"
        >
          <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
            + REGISTER PLAYER
          </h3>

          {duplicateWarning && (
            <div className="p-2 rounded-xl bg-amber-300 text-slate-950 border-2 border-black text-xs font-bold">
              Duplicate player profile detected in this tournament!
            </div>
          )}

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Rohit Verma"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Age</label>
              <input
                type="number"
                min={12}
                max={65}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-bebas text-[11px] uppercase mb-1">Nationality</label>
              <input
                type="text"
                required
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Primary Role</label>
              <select
                value={primaryRole}
                onChange={(e) => setPrimaryRole(e.target.value as typeof primaryRole)}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="batsman">Batsman</option>
                <option value="bowler">Bowler</option>
                <option value="all_rounder">All-Rounder</option>
                <option value="wicketkeeper">Wicketkeeper</option>
              </select>
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Classification</label>
              <select
                value={origin}
                onChange={(e) => setOrigin(e.target.value as 'domestic' | 'overseas')}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="domestic">Domestic</option>
                <option value="overseas">Overseas</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Batting</label>
              <select
                value={battingStyle}
                onChange={(e) => setBattingStyle(e.target.value as 'right' | 'left')}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="right">Right Hand</option>
                <option value="left">Left Hand</option>
              </select>
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Bowling Style</label>
              <select
                value={bowlingStyle}
                onChange={(e) => setBowlingStyle(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="fast">Fast</option>
                <option value="fast_medium">Fast Medium</option>
                <option value="medium">Medium</option>
                <option value="off_break">Off Spin</option>
                <option value="leg_break">Leg Spin</option>
                <option value="orthodox">Left-Arm Orthodox</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Category</label>
              <select
                value={categoryName}
                onChange={(e) => {
                  setCategoryName(e.target.value);
                  const found = categories.find((c) => c.name === e.target.value);
                  if (found) setBasePrice(String(found.default_base_price));
                }}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                {(categories.length > 0 ? categories : [{ id: '1', name: 'Standard' }]).map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">
                Base Price ({currency.symbol})
              </label>
              <input
                type="number"
                min={0}
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={isWk}
              onChange={(e) => setIsWk(e.target.checked)}
              className="w-4 h-4 rounded border-2 border-black"
            />
            <span>Can keep wickets</span>
          </label>

          <div>
            <label className="block font-bebas text-[11px] uppercase mb-1">Previous Teams (comma separated)</label>
            <input
              type="text"
              value={previousTeams}
              onChange={(e) => setPreviousTeams(e.target.value)}
              placeholder="CSK, RCB"
              className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
            />
          </div>

          <div>
            <label className="block font-bebas text-[11px] uppercase mb-1">Profile Photograph</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              className="w-full text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-2 file:border-black file:bg-cyan-200 file:font-comic"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !tournamentId}
            className="comic-button w-full py-2.5 rounded-xl bg-[#4ade80] hover:bg-emerald-400 text-slate-950 font-comic text-sm uppercase"
          >
            {saving ? 'SAVING...' : '+ ADD PLAYER TO POOL'}
          </button>
        </form>

        {/* Player Pool Table & Filters */}
        <div className="lg:col-span-8 comic-card-blue bg-white dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-black dark:border-slate-700 pb-3">
            <h3 className="font-comic text-lg uppercase">
              REGISTERED PLAYERS ({filteredRegistrations.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="all">All Roles</option>
                <option value="batsman">Batsman</option>
                <option value="bowler">Bowler</option>
                <option value="all_rounder">All-Rounder</option>
                <option value="wicketkeeper">Wicketkeeper</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border-2 border-black text-xs font-bold"
              >
                <option value="all">All Statuses</option>
                <option value="upcoming">Upcoming</option>
                <option value="sold">Sold</option>
                <option value="unsold">Unsold</option>
                <option value="retained">Retained</option>
                <option value="withdrawn">Withdrawn</option>
              </select>
            </div>
          </div>

          {filteredRegistrations.length === 0 ? (
            <p className="font-bebas text-sm text-slate-600 dark:text-slate-400 text-center py-10">
              NO PLAYERS MATCH YOUR FILTER. ADD PLAYERS OR BULK IMPORT VIA CSV/EXCEL.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-[580px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="font-bebas text-sm uppercase border-b-2 border-black dark:border-slate-700">
                    <th className="py-2 px-2">Player</th>
                    <th className="py-2 px-2">Role / Style</th>
                    <th className="py-2 px-2">Category</th>
                    <th className="py-2 px-2">Base Price</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/15 dark:divide-slate-800">
                  {filteredRegistrations.map((reg) => (
                    <tr key={reg.id} className="hover:bg-amber-50 dark:hover:bg-slate-800/70">
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2.5">
                          {reg.player.photo_url ? (
                            <img
                              src={reg.player.photo_url}
                              alt={reg.player.full_name}
                              className="w-9 h-9 rounded-xl border-2 border-black object-cover shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-xl border-2 border-black bg-cyan-200 text-slate-950 flex items-center justify-center font-comic text-xs shrink-0">
                              {reg.player.full_name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <p className="font-comic text-sm">{reg.player.full_name}</p>
                            <p className="font-bebas text-[11px] text-slate-600 dark:text-slate-400">
                              {reg.player.nationality} • {reg.player.player_origin.toUpperCase()}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-bold capitalize">
                        {reg.player.primary_role.replace('_', ' ')}
                        <span className="block text-[10px] text-slate-500">
                          {reg.player.batting_style} bat • {reg.player.bowling_style}
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        <span className="px-2 py-0.5 rounded-lg bg-[#FEF08A] text-slate-950 border border-black font-comic text-[10px]">
                          {reg.category_name}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 font-mono font-black">
                        {formatAuctionCurrency(Number(reg.base_price), currency)}
                      </td>
                      <td className="py-2.5 px-2">
                        <span className="px-2 py-0.5 rounded-full bg-cyan-200 text-slate-950 border border-black font-comic text-[10px] uppercase">
                          {reg.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewPlayer(reg)}
                          className="comic-button px-2 py-1 rounded-lg bg-amber-300 text-slate-950 font-comic text-[10px]"
                        >
                          VIEW / RETAIN
                        </button>
                        {reg.status === 'upcoming' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRegistration(reg.id)}
                            className="comic-button px-2 py-1 rounded-lg bg-rose-500 text-white font-comic text-[10px]"
                          >
                            DEL
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Player Preview & Retention Modal */}
      {previewPlayer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75">
          <div className="bg-[#FEF08A] dark:bg-slate-900 border-t-3 sm:border-3 border-black rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 shadow-[8px_8px_0px_#000] space-y-4 text-slate-950 dark:text-white">
            <div className="flex items-center justify-between border-b-2 border-black pb-2">
              <h4 className="font-comic text-xl uppercase">{previewPlayer.player.full_name}</h4>
              <button
                onClick={() => setPreviewPlayer(null)}
                className="w-8 h-8 rounded-xl bg-white border-2 border-black text-slate-950 font-comic"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs bg-white dark:bg-slate-800 p-3 rounded-2xl border-2 border-black">
              <p><strong>Role:</strong> {previewPlayer.player.primary_role}</p>
              <p><strong>Origin:</strong> {previewPlayer.player.player_origin}</p>
              <p><strong>Batting:</strong> {previewPlayer.player.batting_style}</p>
              <p><strong>Bowling:</strong> {previewPlayer.player.bowling_style}</p>
              <p><strong>Category:</strong> {previewPlayer.category_name}</p>
              <p><strong>Base:</strong> {formatAuctionCurrency(Number(previewPlayer.base_price), currency)}</p>
            </div>
            {previewPlayer.status === 'upcoming' && teams.length > 0 && (
              <div className="p-3 rounded-2xl bg-emerald-200 dark:bg-slate-800 border-2 border-black space-y-2">
                <p className="font-comic text-xs uppercase text-slate-950 dark:text-white">
                  PRE-AUCTION RETENTION
                </p>
                <div className="flex gap-2">
                  <select
                    value={retainTeamId}
                    onChange={(e) => setRetainTeamId(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded-xl bg-white border-2 border-black text-slate-950 text-xs font-bold"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={retainPrice}
                    onChange={(e) => setRetainPrice(e.target.value)}
                    className="w-28 px-2.5 py-1.5 rounded-xl bg-white border-2 border-black text-slate-950 text-xs font-mono font-bold"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleRetain(previewPlayer.id)}
                  className="comic-button w-full py-2 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-xs"
                >
                  ASSIGN RETENTION
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
