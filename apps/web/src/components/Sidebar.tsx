'use client';

import React from 'react';
import Link from 'next/link';
import { ComicIcon, type AuctionIconName } from './ComicIcons';

export type AuctionNavTab =
  | 'overview'
  | 'organisations'
  | 'tournaments'
  | 'teams'
  | 'players'
  | 'setup'
  | 'live'
  | 'squads'
  | 'analytics'
  | 'reports'
  | 'settings';

interface SidebarProps {
  activeTab: AuctionNavTab;
  onTabChange: (tab: AuctionNavTab) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  liveSessionId?: string | null;
  onOpenQuickSession?: () => void;
}

const NAV_ITEMS: { id: AuctionNavTab; label: string; icon: AuctionIconName; badge?: string }[] = [
  { id: 'overview', label: 'Auction Overview', icon: 'overview', badge: 'HQ' },
  { id: 'organisations', label: 'Organisations', icon: 'organisations', badge: 'SAAS' },
  { id: 'tournaments', label: 'Tournaments', icon: 'tournaments' },
  { id: 'teams', label: 'Teams & Franchises', icon: 'teams', badge: 'PURSE' },
  { id: 'players', label: 'Player Database', icon: 'players', badge: 'POOL' },
  { id: 'setup', label: 'Auction Setup', icon: 'setup', badge: 'RULES' },
  { id: 'live', label: 'Live Auction', icon: 'live', badge: 'LIVE' },
  { id: 'squads', label: 'Squads & Rosters', icon: 'squads' },
  { id: 'analytics', label: 'Analytics', icon: 'analytics', badge: 'CHARTS' },
  { id: 'reports', label: 'Reports & Export', icon: 'reports', badge: 'PDF/XLS' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export function Sidebar({
  activeTab,
  onTabChange,
  isOpenMobile,
  onCloseMobile,
  liveSessionId,
  onOpenQuickSession,
}: SidebarProps) {
  return (
    <>
      {isOpenMobile && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden backdrop-blur-xs transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      <aside
        aria-hidden={!isOpenMobile ? true : undefined}
        className={`fixed lg:sticky top-0 left-0 z-50 safe-top h-dvh lg:h-screen w-64 lg:w-72 flex flex-col bg-[#FEF08A] dark:bg-[#0F172A] comic-halftone-yellow dark:bg-none border-r-3 border-black shadow-[4px_0px_0px_#000] transition-transform duration-200 shrink-0 select-none ${
          isOpenMobile
            ? 'translate-x-0 visible pointer-events-auto'
            : '-translate-x-full invisible pointer-events-none lg:translate-x-0 lg:visible lg:pointer-events-auto'
        }`}
      >
        {/* Brand Header (Exact CricketLive Parity) */}
        <div className="min-h-14 sm:min-h-16 py-2 flex items-center justify-between px-4 border-b-3 border-black bg-amber-400 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl border-2 border-black shadow-[2px_2px_0px_#000] rotate-[-4deg] bg-slate-950 flex items-center justify-center shrink-0">
              <ComicIcon name="gavel" size={22} />
            </div>
            <div>
              <span className="font-comic text-2xl tracking-wide text-slate-950 flex items-center gap-1 leading-none">
                PITCHPULSE<span className="text-rose-600 text-xs">!</span>
              </span>
              <span className="block text-[10px] font-bebas text-slate-900 uppercase tracking-widest mt-0.5">
                CRICKET AUCTION ENGINE
              </span>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="lg:hidden text-slate-900 font-bold p-1 rounded-lg border-2 border-black bg-white"
            aria-label="Close Navigation"
          >
            ✕
          </button>
        </div>

        {/* Quick Live Launch Button */}
        {onOpenQuickSession && (
          <div className="p-2.5 pb-0 shrink-0">
            <button
              onClick={() => {
                onOpenQuickSession();
                onCloseMobile();
              }}
              className="comic-button w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-comic text-sm tracking-wide border-2 border-black shadow-[3px_3px_0px_#000]"
            >
              <ComicIcon name="bolt" size={16} />
              <span>LAUNCH LIVE AUCTION</span>
            </button>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onTabChange(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-sans font-extrabold text-xs tracking-wide transition-all ${
                  isActive
                    ? 'bg-[#0284c7] text-white border-2 border-black shadow-[2.5px_2.5px_0px_#000]'
                    : 'bg-white/90 dark:bg-slate-800 hover:bg-cyan-200 dark:hover:bg-slate-700 text-slate-950 dark:text-slate-100 border-2 border-black/30 dark:border-slate-700 shadow-[1.5px_1.5px_0px_#000]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ComicIcon name={item.icon} size={17} />
                  <span className="truncate">{item.label}</span>
                </div>
                {item.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-comic uppercase tracking-wider border border-black shrink-0 ${
                      isActive ? 'bg-yellow-300 text-black' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Portal Shortcuts */}
        <div className="p-2.5 border-t-3 border-black bg-amber-300/90 dark:bg-slate-900 shrink-0 space-y-2">
          <div className="p-2.5 rounded-xl bg-cyan-200 dark:bg-slate-800 border-2 border-black shadow-[3px_3px_0px_#000]">
            <div className="flex items-center gap-1.5 mb-1">
              <ComicIcon name="projector" size={15} />
              <span className="text-[11px] font-comic text-slate-950 dark:text-white uppercase">
                Venue & Team Portals
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Link
                href={liveSessionId ? `/live/${liveSessionId}` : '/live/demo'}
                target="_blank"
                className="comic-button flex items-center justify-center gap-1 py-1.5 px-2 bg-[#4ade80] hover:bg-emerald-300 text-slate-950 font-comic text-[11px] rounded-lg border-2 border-black"
              >
                <span>LED SCREEN</span>
              </Link>
              <Link
                href="/rep"
                className="comic-button flex items-center justify-center gap-1 py-1.5 px-2 bg-[#FEF08A] hover:bg-yellow-200 text-slate-950 font-comic text-[11px] rounded-lg border-2 border-black"
              >
                <span>TEAM REP</span>
              </Link>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
