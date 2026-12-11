'use client';

import React, { useState, useEffect } from 'react';
import {
  createTeam,
  ensureWorkspaceInitialized,
  uploadAuctionMedia,
  type OrganisationRow,
  type TeamRow,
  type PlayerCategoryRow,
  type RegistrationWithPlayer,
} from '@/lib/auction-api';
import { supabase } from '@/lib/supabase';
import { computeTeamPurseSummary, formatAuctionCurrency, type CurrencyConfig } from '@auction/engine';
import { ComicIcon } from './ComicIcons';

interface TeamMemberRow {
  id: string;
  team_id: string;
  user_id: string;
  role: 'team_owner' | 'team_rep';
  can_bid: boolean;
  profile?: { full_name: string; email: string | null } | null;
}

interface TeamsViewProps {
  activeOrg: OrganisationRow | null;
  tournamentId: string;
  teams: TeamRow[];
  categories: PlayerCategoryRow[];
  registrations: RegistrationWithPlayer[];
  currency: CurrencyConfig;
  defaultPurse?: number;
  userEmail?: string | null;
  onOpenAuth?: () => void;
  onWorkspaceCreated?: (orgId: string, tournamentId: string) => void;
  onRefresh: (overrideOrgId?: string, overrideTrnId?: string) => Promise<void>;
}

export function TeamsView({
  activeOrg,
  tournamentId,
  teams,
  categories,
  registrations,
  currency,
  defaultPurse = 100000000,
  userEmail,
  onOpenAuth,
  onWorkspaceCreated,
  onRefresh,
}: TeamsViewProps) {
  const [name, setName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#0284c7');
  const [initialBudget, setInitialBudget] = useState(String(defaultPurse));
  const [squadCountsMap, setSquadCountsMap] = useState<
    Record<string, { squadCount: number; overseasCount: number }>
  >({});
  const [minSquad, setMinSquad] = useState('15');
  const [maxSquad, setMaxSquad] = useState('22');
  const [maxOverseas, setMaxOverseas] = useState('8');
  const [rtmCount, setRtmCount] = useState('2');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [teamMembers, setTeamMembers] = useState<TeamMemberRow[]>([]);
  const [repEmail, setRepEmail] = useState('');
  const [repRole, setRepRole] = useState<'team_rep' | 'team_owner'>('team_rep');
  const [catLimitsDraft, setCatLimitsDraft] = useState<Record<string, { min?: number; max?: number }>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const selectedTeam = teams.find((t) => t.id === selectedTeamId) || teams[0] || null;

  useEffect(() => {
    if (selectedTeam && selectedTeam.id !== selectedTeamId) {
      setSelectedTeamId(selectedTeam.id);
    }
  }, [teams, selectedTeam, selectedTeamId]);

  useEffect(() => {
    setInitialBudget(String(defaultPurse));
  }, [defaultPurse]);

  useEffect(() => {
    if (!tournamentId) {
      setSquadCountsMap({});
      return;
    }
    supabase
      .from('auction_squads')
      .select('team_id, is_overseas')
      .eq('tournament_id', tournamentId)
      .then(({ data }) => {
        const next: Record<string, { squadCount: number; overseasCount: number }> = {};
        for (const row of data || []) {
          const cur = next[row.team_id] || { squadCount: 0, overseasCount: 0 };
          cur.squadCount += 1;
          if (row.is_overseas) cur.overseasCount += 1;
          next[row.team_id] = cur;
        }
        setSquadCountsMap(next);
      });
  }, [tournamentId, teams]);

  useEffect(() => {
    if (!selectedTeam) {
      setTeamMembers([]);
      setCatLimitsDraft({});
      return;
    }
    setCatLimitsDraft(selectedTeam.category_limits || {});
    supabase
      .from('auction_team_members')
      .select('id, team_id, user_id, role, can_bid')
      .eq('team_id', selectedTeam.id)
      .then(({ data }) => {
        setTeamMembers((data || []) as TeamMemberRow[]);
      });
  }, [selectedTeam]);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userEmail) {
      setError('Please sign in first to register a franchise team.');
      onOpenAuth?.();
      return;
    }
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const { orgId, trnId } = await ensureWorkspaceInitialized({
        activeOrgId: activeOrg?.id,
        tournamentId,
      });
      if (orgId !== activeOrg?.id || trnId !== tournamentId) {
        onWorkspaceCreated?.(orgId, trnId);
      }
      let logoUrl: string | undefined;
      if (logoFile) {
        logoUrl = await uploadAuctionMedia('auction-team-logos', trnId, logoFile);
      }
      const created = await createTeam({
        org_id: orgId,
        tournament_id: trnId,
        name,
        short_code: shortCode,
        logo_url: logoUrl,
        primary_color: primaryColor,
        initial_budget: Math.max(0, Number(initialBudget) || 0),
        min_squad_size: Math.max(1, Number(minSquad) || 15),
        max_squad_size: Math.max(Number(minSquad) || 15, Number(maxSquad) || 22),
        max_overseas: Math.max(0, Number(maxOverseas) || 8),
        rtm_remaining: Math.max(0, Number(rtmCount) || 0),
      });
      setName('');
      setShortCode('');
      setLogoFile(null);
      await onRefresh(orgId, trnId);
      setSelectedTeamId(created.id);
      setStatusMsg(`Franchise "${created.name}" registered!`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create team');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignRepresentative = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeam || !repEmail.trim()) return;
    setError(null);
    setStatusMsg(null);
    try {
      const { data: profile, error: pErr } = await supabase
        .from('auction_profiles')
        .select('id, email, full_name')
        .ilike('email', repEmail.trim())
        .maybeSingle();

      if (pErr || !profile) {
        throw new Error('No registered user found with that email. Ask them to sign up first.');
      }

      const { error: mErr } = await supabase.from('auction_team_members').upsert(
        {
          team_id: selectedTeam.id,
          tournament_id: tournamentId,
          user_id: profile.id,
          role: repRole,
          can_bid: true,
        },
        { onConflict: 'team_id,user_id' }
      );
      if (mErr) throw new Error(mErr.message);

      setRepEmail('');
      setStatusMsg(`Assigned ${profile.email} as ${repRole.replace('_', ' ')} for ${selectedTeam.name}.`);
      const { data } = await supabase
        .from('auction_team_members')
        .select('id, team_id, user_id, role, can_bid')
        .eq('team_id', selectedTeam.id);
      setTeamMembers((data || []) as TeamMemberRow[]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to assign representative');
    }
  };

  const handleSaveCategoryMatrix = async () => {
    if (!selectedTeam) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const { error: uErr } = await supabase
        .from('auction_teams')
        .update({ category_limits: catLimitsDraft, updated_at: new Date().toISOString() })
        .eq('id', selectedTeam.id);
      if (uErr) throw new Error(uErr.message);
      await onRefresh();
      setStatusMsg(`Saved category quota rules for ${selectedTeam.name}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save category rules');
    } finally {
      setSaving(false);
    }
  };

  const minPoolBasePrice = registrations.reduce(
    (min, r) => (r.status === 'upcoming' || r.status === 'reopened' ? Math.min(min, Number(r.base_price)) : min),
    2000000
  );

  return (
    <div className="space-y-6">
      <div className="comic-card-yellow bg-[#FEF08A] comic-halftone-yellow p-5 text-slate-950 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-amber-400 border-2 border-black flex items-center justify-center shadow-[3px_3px_0px_#000]">
            <ComicIcon name="teams" size={26} />
          </span>
          <div>
            <h2 className="font-comic text-2xl uppercase">TEAMS & FRANCHISE MANAGEMENT</h2>
            <p className="font-bebas text-sm text-slate-800">
              BUDGETS • SQUAD CONSTRAINTS • OVERSEAS CAPS • TEAM REPRESENTATIVE ACCESS
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-500 text-white border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded-2xl bg-[#4ade80] text-slate-950 border-2 border-black font-bold text-xs shadow-[3px_3px_0px_#000]">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create Franchise Form */}
        <form
          onSubmit={handleCreateTeam}
          className="lg:col-span-5 comic-card-cyan bg-[#67e8f9] dark:bg-slate-900 comic-halftone-cyan dark:bg-none p-5 text-slate-950 dark:text-white space-y-3"
        >
          <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
            + REGISTER FRANCHISE TEAM
          </h3>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block font-comic text-[11px] uppercase mb-1">Team Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Royal Strikers"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
              />
            </div>
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Code</label>
              <input
                type="text"
                required
                maxLength={5}
                value={shortCode}
                onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                placeholder="RSK"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-black uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">
                Initial Budget ({currency.symbol})
              </label>
              <input
                type="number"
                required
                min={0}
                value={initialBudget}
                onChange={(e) => setInitialBudget(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
                = {formatAuctionCurrency(Number(initialBudget) || 0, currency)}
              </span>
            </div>
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Team Color</label>
              <input
                type="color"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="w-full h-10 rounded-xl bg-white border-2 border-black p-1"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Min Squad</label>
              <input
                type="number"
                min={1}
                value={minSquad}
                onChange={(e) => setMinSquad(e.target.value)}
                className="w-full px-2 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Max Squad</label>
              <input
                type="number"
                min={1}
                value={maxSquad}
                onChange={(e) => setMaxSquad(e.target.value)}
                className="w-full px-2 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">Max OS</label>
              <input
                type="number"
                min={0}
                value={maxOverseas}
                onChange={(e) => setMaxOverseas(e.target.value)}
                className="w-full px-2 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bebas text-[11px] uppercase mb-1">RTM Cards</label>
              <input
                type="number"
                min={0}
                value={rtmCount}
                onChange={(e) => setRtmCount(e.target.value)}
                className="w-full px-2 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block font-comic text-[11px] uppercase mb-1">Team Logo</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
              className="w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-2 file:border-black file:bg-[#FEF08A] file:font-comic"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !tournamentId}
            className="comic-button w-full py-2.5 rounded-xl bg-[#4ade80] hover:bg-emerald-400 text-slate-950 font-comic text-sm uppercase"
          >
            {saving ? 'SAVING...' : '+ REGISTER TEAM'}
          </button>
        </form>

        {/* Teams List & Composition Comparison */}
        <div className="lg:col-span-7 space-y-5">
          <div className="comic-card-blue bg-white dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
            <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
              TOURNAMENT FRANCHISES ({teams.length})
            </h3>
            {teams.length === 0 ? (
              <p className="font-bebas text-sm text-slate-600 dark:text-slate-400 text-center py-6">
                NO TEAMS REGISTERED FOR THIS TOURNAMENT YET.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {teams.map((t) => {
                  const counts = squadCountsMap[t.id] || { squadCount: 0, overseasCount: 0 };
                  const summary = computeTeamPurseSummary(
                    {
                      id: t.id,
                      name: t.name,
                      shortCode: t.short_code,
                      initialBudget: Number(t.initial_budget),
                      remainingPurse: Number(t.remaining_purse),
                      totalSpent: Number(t.total_spent),
                      minSquadSize: t.min_squad_size,
                      maxSquadSize: t.max_squad_size,
                      maxOverseas: t.max_overseas,
                      rtmRemaining: t.rtm_remaining,
                      squadCount: counts.squadCount,
                      overseasCount: counts.overseasCount,
                      categoryCounts: {},
                      categoryLimits: t.category_limits || {},
                    },
                    minPoolBasePrice
                  );
                  const isSel = selectedTeam?.id === t.id;
                  return (
                    <div
                      key={t.id}
                      onClick={() => setSelectedTeamId(t.id)}
                      className={`p-3.5 rounded-2xl border-2 border-black cursor-pointer transition space-y-2 ${
                        isSel
                          ? 'bg-[#FEF08A] text-slate-950 shadow-[4px_4px_0px_#000]'
                          : 'bg-slate-50 dark:bg-slate-800 hover:bg-cyan-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {t.logo_url ? (
                            <img src={t.logo_url} alt={t.name} className="w-9 h-9 rounded-lg border-2 border-black object-cover bg-white" />
                          ) : (
                            <span
                              className="w-9 h-9 rounded-lg border-2 border-black flex items-center justify-center font-comic text-xs text-white shrink-0"
                              style={{ backgroundColor: t.primary_color || '#0284c7' }}
                            >
                              {t.short_code}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-comic text-sm truncate">{t.name}</p>
                            <p className="font-bebas text-[11px] text-slate-600 dark:text-slate-400">
                              SQUAD: {t.min_squad_size}-{t.max_squad_size} • OS MAX: {t.max_overseas} • RTM: {t.rtm_remaining}
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-black/15">
                        <span className="font-bebas uppercase">Remaining Purse</span>
                        <span className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                          {formatAuctionCurrency(summary.remainingPurse, currency)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Assign Team Owner / Representative */}
          {selectedTeam && (
            <div className="comic-card-green bg-[#86efac] dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
              <div className="flex items-center justify-between border-b-2 border-black dark:border-slate-700 pb-2">
                <h3 className="font-comic text-base uppercase">
                  TEAM ACCESS: {selectedTeam.name} ({selectedTeam.short_code})
                </h3>
                <span className="font-mono text-xs bg-white text-slate-950 px-2 py-0.5 rounded border border-black">
                  {teamMembers.length} REPS
                </span>
              </div>

              <form onSubmit={handleAssignRepresentative} className="flex flex-wrap gap-2">
                <input
                  type="email"
                  required
                  value={repEmail}
                  onChange={(e) => setRepEmail(e.target.value)}
                  placeholder="Registered user email..."
                  className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
                />
                <select
                  value={repRole}
                  onChange={(e) => setRepRole(e.target.value as 'team_rep' | 'team_owner')}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-bold"
                >
                  <option value="team_rep">Team Representative (Bidder)</option>
                  <option value="team_owner">Team Owner</option>
                </select>
                <button
                  type="submit"
                  className="comic-button px-4 py-2 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs"
                >
                  + ASSIGN ACCESS
                </button>
              </form>

              {categories.length > 0 && (
                <div className="pt-3 border-t-2 border-black/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-comic text-xs uppercase">CATEGORY QUOTA RULES MATRIX</span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveCategoryMatrix}
                      className="comic-button px-3 py-1 rounded-lg bg-[#0284c7] text-white font-comic text-[11px]"
                    >
                      SAVE MATRIX
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {categories.map((cat) => {
                      const lim = catLimitsDraft[cat.name] || {};
                      return (
                        <div
                          key={cat.id}
                          className="p-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-comic truncate">{cat.name}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <input
                              type="number"
                              min={0}
                              placeholder="Min"
                              value={lim.min ?? ''}
                              onChange={(e) =>
                                setCatLimitsDraft((prev) => ({
                                  ...prev,
                                  [cat.name]: {
                                    ...prev[cat.name],
                                    min: e.target.value === '' ? undefined : Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-12 px-1.5 py-1 rounded border border-black font-mono text-[11px] text-slate-950"
                            />
                            <input
                              type="number"
                              min={0}
                              placeholder="Max"
                              value={lim.max ?? ''}
                              onChange={(e) =>
                                setCatLimitsDraft((prev) => ({
                                  ...prev,
                                  [cat.name]: {
                                    ...prev[cat.name],
                                    max: e.target.value === '' ? undefined : Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-12 px-1.5 py-1 rounded border border-black font-mono text-[11px] text-slate-950"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
