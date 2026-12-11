'use client';

import React from 'react';
import Link from 'next/link';
import { formatAuctionCurrency, type CurrencyConfig } from '@auction/engine';
import type {
  OrganisationRow,
  TournamentRow,
  TeamRow,
  RegistrationWithPlayer,
  AuctionSessionRow,
} from '@/lib/auction-api';
import type { AuctionNavTab } from './Sidebar';
import { ComicIcon } from './ComicIcons';

interface OverviewDashboardProps {
  organisations: OrganisationRow[];
  activeOrg: OrganisationRow | null;
  tournaments: TournamentRow[];
  activeTournament: TournamentRow | null;
  teams: TeamRow[];
  registrations: RegistrationWithPlayer[];
  sessions: AuctionSessionRow[];
  currency: CurrencyConfig;
  userEmail: string | null;
  onNavigate: (tab: AuctionNavTab) => void;
  onOpenAuth: () => void;
  onOpenShareLed?: () => void;
}

export function OverviewDashboard({
  organisations,
  activeOrg,
  tournaments,
  activeTournament,
  teams,
  registrations,
  sessions,
  currency,
  userEmail,
  onNavigate,
  onOpenAuth,
  onOpenShareLed,
}: OverviewDashboardProps) {
  const soldCount = registrations.filter((r) => r.status === 'sold' || r.status === 'retained').length;
  const unsoldCount = registrations.filter((r) => r.status === 'unsold').length;
  const liveSession = sessions.find((s) => s.status === 'live' || s.status === 'paused') || sessions[0];
  const totalSpent = teams.reduce((acc, t) => acc + Number(t.total_spent || 0), 0);
  const totalRemaining = teams.reduce((acc, t) => acc + Number(t.remaining_purse || 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Comic Pop-Art Banner (Exact CricketLive Visual Language) */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 border-3 sm:border-4 border-black shadow-[6px_6px_0px_#000] relative overflow-hidden">
        <div className="absolute inset-0 comic-halftone-yellow opacity-40 pointer-events-none" />

        <div className="relative z-10 space-y-2 text-center md:text-left">
          <div className="inline-flex items-center gap-2 bg-rose-600 text-white px-3 py-1 rounded-xl font-comic text-xs uppercase border-2 border-black shadow-[2px_2px_0px_#000] -rotate-1">
            <span>🔨</span>
            <span>GOING ONCE • GOING TWICE • SOLD!</span>
          </div>
          <h1 className="comic-title-3d text-3xl sm:text-5xl tracking-wider leading-none">
            PITCHPULSE AUCTION!
          </h1>
          <p className="font-bebas text-sm sm:text-base tracking-widest text-slate-950 uppercase font-black bg-yellow-200 px-3 py-0.5 rounded-full border border-black inline-block shadow-[2px_2px_0px_#000]">
            {activeOrg ? activeOrg.name : 'COMMERCIAL MULTI-ORG AUCTION PLATFORM'}
            {activeTournament ? ` • ${activeTournament.name}` : ''}
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5 shrink-0">
          {!userEmail ? (
            <button
              onClick={onOpenAuth}
              className="comic-button px-5 py-3 rounded-2xl bg-[#0284c7] hover:bg-sky-500 text-white font-comic text-sm uppercase"
            >
              SIGN IN TO GET STARTED
            </button>
          ) : (
            <>
              <button
                onClick={() => onNavigate('live')}
                className="comic-button px-4 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-400 text-white font-comic text-sm uppercase flex items-center gap-2"
              >
                <ComicIcon name="gavel" size={18} />
                <span>OPEN LIVE COCKPIT</span>
              </button>
              {liveSession && (
                <>
                  {onOpenShareLed && (
                    <button
                      type="button"
                      onClick={onOpenShareLed}
                      className="comic-button px-4 py-2.5 rounded-2xl bg-[#FEF08A] hover:bg-yellow-200 text-slate-950 font-comic text-sm uppercase flex items-center gap-2"
                    >
                      <ComicIcon name="projector" size={18} />
                      <span>SHARE LED / QR</span>
                    </button>
                  )}
                  <Link
                    href={`/live/${liveSession.id}`}
                    target="_blank"
                    className="comic-button px-4 py-2.5 rounded-2xl bg-[#4ade80] hover:bg-emerald-300 text-slate-950 font-comic text-sm uppercase flex items-center gap-2"
                  >
                    <ComicIcon name="projector" size={18} />
                    <span>PUBLIC LED SCREEN</span>
                  </Link>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Key Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="comic-card-blue bg-[#0284c7] comic-halftone-blue p-4 text-white">
          <div className="flex items-center justify-between mb-1">
            <span className="font-bebas text-xs uppercase tracking-wider bg-black/30 px-2 py-0.5 rounded">
              ORGANISATIONS / CUPS
            </span>
            <ComicIcon name="tournaments" size={20} />
          </div>
          <p className="font-comic text-3xl comic-text-shadow-sm tabular-numbers">
            {organisations.length} / {tournaments.length}
          </p>
          <p className="font-bebas text-xs text-cyan-100 mt-1">
            ACTIVE MULTI-TENANT WORKSPACE
          </p>
        </div>

        <div className="comic-card-yellow bg-[#FEF08A] comic-halftone-yellow p-4 text-slate-950">
          <div className="flex items-center justify-between mb-1">
            <span className="font-bebas text-xs uppercase tracking-wider bg-amber-300 border border-black px-2 py-0.5 rounded">
              FRANCHISE TEAMS
            </span>
            <ComicIcon name="teams" size={20} />
          </div>
          <p className="font-comic text-3xl tabular-numbers">{teams.length}</p>
          <p className="font-bebas text-xs text-slate-700 mt-1">
            REMAINING PURSE: {formatAuctionCurrency(totalRemaining, currency)}
          </p>
        </div>

        <div className="comic-card-green bg-[#86efac] comic-halftone-green p-4 text-slate-950">
          <div className="flex items-center justify-between mb-1">
            <span className="font-bebas text-xs uppercase tracking-wider bg-white border border-black px-2 py-0.5 rounded">
              PLAYER POOL
            </span>
            <ComicIcon name="players" size={20} />
          </div>
          <p className="font-comic text-3xl tabular-numbers">
            {soldCount} <span className="text-base font-bebas">/ {registrations.length} SOLD</span>
          </p>
          <p className="font-bebas text-xs text-slate-800 mt-1">
            {unsoldCount} UNSOLD • {registrations.length - soldCount - unsoldCount} PENDING
          </p>
        </div>

        <div className="comic-card-orange bg-[#fdba74] comic-halftone-orange p-4 text-slate-950">
          <div className="flex items-center justify-between mb-1">
            <span className="font-bebas text-xs uppercase tracking-wider bg-white border border-black px-2 py-0.5 rounded">
              AUCTION SPEND
            </span>
            <ComicIcon name="purse" size={20} />
          </div>
          <p className="font-comic text-2xl sm:text-3xl tabular-numbers">
            {formatAuctionCurrency(totalSpent, currency)}
          </p>
          <p className="font-bebas text-xs text-slate-800 mt-1">
            ATOMIC LEDGER VERIFIED
          </p>
        </div>
      </div>

      {/* Quick Actions & Onboarding Pipeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 comic-card-cyan bg-[#67e8f9] dark:bg-slate-900 comic-halftone-cyan dark:bg-none p-5 text-slate-950 dark:text-white space-y-4">
          <div className="flex items-center justify-between border-b-2 border-black dark:border-slate-700 pb-3">
            <h2 className="font-comic text-xl uppercase">AUCTION SETUP PIPELINE</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-white text-slate-950 border-2 border-black font-comic text-[10px]">
              STEP-BY-STEP
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { tab: 'organisations' as AuctionNavTab, step: '1. ORGANISATION', desc: 'Create league / council & branding', done: organisations.length > 0 },
              { tab: 'tournaments' as AuctionNavTab, step: '2. TOURNAMENT', desc: 'Configure dates, venue & categories', done: tournaments.length > 0 },
              { tab: 'teams' as AuctionNavTab, step: '3. TEAMS & PURSES', desc: 'Budgets, squad caps & team reps', done: teams.length >= 2 },
              { tab: 'players' as AuctionNavTab, step: '4. PLAYER POOL', desc: 'Register or bulk import CSV/Excel', done: registrations.length > 0 },
              { tab: 'setup' as AuctionNavTab, step: '5. AUCTION RULES', desc: 'Increments, timers, RTM & queue', done: sessions.length > 0 },
              { tab: 'live' as AuctionNavTab, step: '6. GO LIVE!', desc: 'Run real-time bidding & LED screen', done: Boolean(liveSession && liveSession.status === 'live') },
            ].map((item) => (
              <button
                key={item.step}
                onClick={() => onNavigate(item.tab)}
                className="comic-button p-3 rounded-2xl bg-white dark:bg-slate-800 hover:bg-yellow-100 dark:hover:bg-slate-700 text-left flex items-start justify-between gap-2"
              >
                <div>
                  <span className="block font-comic text-sm text-slate-950 dark:text-white">
                    {item.step}
                  </span>
                  <span className="block font-bebas text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {item.desc}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-lg border border-black font-comic text-[10px] shrink-0 ${
                    item.done ? 'bg-[#4ade80] text-slate-950' : 'bg-amber-200 text-slate-950'
                  }`}
                >
                  {item.done ? 'READY' : 'OPEN'}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Team Purse Snapshot */}
        <div className="lg:col-span-5 comic-card-lavender bg-[#e0e7ff] dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
          <div className="flex items-center justify-between border-b-2 border-black dark:border-slate-700 pb-3">
            <h2 className="font-comic text-xl uppercase">FRANCHISE PURSES</h2>
            <button
              onClick={() => onNavigate('teams')}
              className="comic-button px-2.5 py-1 rounded-lg bg-[#FEF08A] text-slate-950 font-comic text-[11px]"
            >
              MANAGE
            </button>
          </div>

          {teams.length === 0 ? (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-800 border-2 border-black text-center">
              <p className="font-comic text-sm">NO TEAMS CONFIGURED YET</p>
              <p className="font-bebas text-xs text-slate-600 dark:text-slate-400 mt-1">
                ADD FRANCHISE TEAMS TO TRACK PURSES & SQUADS.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {teams.map((t) => {
                const spentPct = t.initial_budget > 0 ? Math.round((t.total_spent / t.initial_budget) * 100) : 0;
                return (
                  <div
                    key={t.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black shadow-[2px_2px_0px_#000]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-7 h-7 rounded-lg border-2 border-black flex items-center justify-center font-comic text-[11px] text-white shrink-0"
                          style={{ backgroundColor: t.primary_color || '#0284c7' }}
                        >
                          {t.short_code}
                        </span>
                        <span className="font-comic text-sm truncate">{t.name}</span>
                      </div>
                      <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 shrink-0">
                        {formatAuctionCurrency(Number(t.remaining_purse), currency)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-slate-200 dark:bg-slate-700 border border-black overflow-hidden">
                      <div
                        className="h-full bg-[#0284c7]"
                        style={{ width: `${Math.min(100, spentPct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
