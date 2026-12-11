'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useTheme } from './ThemeContext';
import { ComicIcon } from './ComicIcons';

interface HeaderProps {
  orgName?: string;
  tournamentName?: string;
  userEmail?: string | null;
  userRoleLabel?: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenMobileSidebar?: () => void;
  onOpenAuthModal: () => void;
  onOpenShareLed?: () => void;
  onSignOut: () => void;
  liveSessionId?: string | null;
}

export function Header({
  orgName,
  tournamentName,
  userEmail,
  userRoleLabel,
  searchQuery,
  onSearchChange,
  onOpenMobileSidebar,
  onOpenAuthModal,
  onOpenShareLed,
  onSignOut,
  liveSessionId,
}: HeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const [showUserMenu, setShowUserMenu] = useState(false);

  return (
    <header className="sticky top-0 z-30 safe-top bg-[#0284c7] text-white border-b-3 border-black shadow-[0_4px_0px_#000] max-w-full">
      <div className="min-h-14 sm:min-h-16 py-1.5 px-3 sm:px-6 flex items-center justify-between gap-2 w-full">
        {/* Left: Mobile Menu & Search */}
        <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
          {onOpenMobileSidebar && (
            <button
              onClick={onOpenMobileSidebar}
              aria-label="Open Navigation Menu"
              className="lg:hidden p-2 rounded-xl text-white hover:bg-sky-600 border-2 border-black bg-sky-500 shadow-[2px_2px_0px_#000] shrink-0 transition"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          )}

          <div className="relative flex-1 min-w-[110px] max-w-xs">
            <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
              <ComicIcon name="search" size={15} />
            </span>
            <input
              type="text"
              placeholder="Search players, teams, tournaments..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="min-w-0 w-full pl-8 pr-7 py-1.5 text-xs sm:text-sm bg-cyan-50 border-2 border-black rounded-xl text-slate-950 placeholder-cyan-800 focus:outline-hidden focus:ring-2 focus:ring-yellow-400 font-bold shadow-[2px_2px_0px_#000]"
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange('')}
                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-xs text-slate-700 hover:text-black font-bold"
              >
                ✕
              </button>
            )}
          </div>

          {orgName && (
            <div className="hidden xl:flex items-center gap-1.5 bg-[#FEF08A] text-slate-950 px-2.5 py-1 rounded-xl border-2 border-black shadow-[2px_2px_0px_#000] text-xs">
              <span className="font-bebas uppercase text-slate-700">ORG:</span>
              <span className="font-comic tracking-wide truncate max-w-[140px]">{orgName}</span>
              {tournamentName && (
                <>
                  <span className="text-slate-400">•</span>
                  <span className="font-bold text-sky-800 truncate max-w-[150px]">{tournamentName}</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {liveSessionId && (
            <>
              {onOpenShareLed && (
                <button
                  type="button"
                  onClick={onOpenShareLed}
                  className="hidden sm:flex comic-button items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-300 hover:bg-amber-200 text-slate-950 font-comic text-xs"
                >
                  <ComicIcon name="projector" size={15} />
                  <span>SHARE LED</span>
                </button>
              )}
              <Link
                href={`/live/${liveSessionId}`}
                target="_blank"
                className="hidden xl:flex comic-button items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-cyan-100 text-slate-950 font-comic text-xs"
              >
                <span>OPEN DISPLAY</span>
              </Link>
            </>
          )}

          <Link
            href="/rep"
            className="hidden md:flex comic-button items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#4ade80] hover:bg-emerald-300 text-slate-950 font-comic text-xs"
          >
            <ComicIcon name="gavel" size={15} />
            <span>REP PORTAL</span>
          </Link>

          {/* Theme Toggle */}
          <button
            onClick={toggleTheme}
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
            className="comic-button p-2 rounded-xl bg-white hover:bg-yellow-200 text-slate-950 flex items-center justify-center"
            aria-label="Toggle theme"
          >
            <ComicIcon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
          </button>

          {/* Account / Auth Button */}
          {userEmail ? (
            <div className="relative">
              <button
                onClick={() => setShowUserMenu((v) => !v)}
                className="comic-button flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs"
              >
                <ComicIcon name="user" size={15} />
                <span className="hidden sm:inline max-w-[120px] truncate">{userEmail.split('@')[0]}</span>
                {userRoleLabel && (
                  <span className="hidden md:inline px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] border border-black">
                    {userRoleLabel}
                  </span>
                )}
              </button>
              {showUserMenu && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-slate-900 border-3 border-black shadow-[4px_4px_0px_#000] p-3 text-slate-950 dark:text-white z-50 space-y-2">
                  <div className="text-xs border-b border-black/20 dark:border-slate-700 pb-2">
                    <p className="font-bold truncate">{userEmail}</p>
                    <p className="font-bebas text-xs text-slate-600 dark:text-slate-400 uppercase">
                      Role: {userRoleLabel || 'MEMBER'}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      onSignOut();
                    }}
                    className="comic-button w-full py-1.5 px-3 rounded-xl bg-rose-500 text-white font-comic text-xs"
                  >
                    SIGN OUT
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={onOpenAuthModal}
              className="comic-button flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FEF08A] hover:bg-yellow-200 text-slate-950 font-comic text-xs"
            >
              <ComicIcon name="user" size={15} />
              <span>SIGN IN</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
