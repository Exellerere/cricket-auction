'use client';

import React, { useState } from 'react';
import { useTheme } from './ThemeContext';
import type { OrganisationRow } from '@/lib/auction-api';
import { isAuctionSoundEnabled, setAuctionSoundEnabled } from '@/lib/audio-effects';
import { ComicIcon } from './ComicIcons';

interface SettingsViewProps {
  activeOrg: OrganisationRow | null;
  activeTournamentId: string;
}

export function SettingsView({ activeOrg, activeTournamentId }: SettingsViewProps) {
  const { theme, toggleTheme } = useTheme();
  const [soundOn, setSoundOn] = useState(() => isAuctionSoundEnabled());
  const [syncPayload, setSyncPayload] = useState<string>('');
  const [loadingSync, setLoadingSync] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setAuctionSoundEnabled(next);
  };

  const handlePreviewCricketLiveExport = async () => {
    if (!activeTournamentId) return;
    setLoadingSync(true);
    try {
      const res = await fetch(`/api/v1/integration/tournaments/${activeTournamentId}`);
      const data = await res.json();
      setSyncPayload(JSON.stringify(data, null, 2));
    } catch (err) {
      setSyncPayload(`Error fetching integration payload: ${String(err)}`);
    } finally {
      setLoadingSync(false);
    }
  };

  const handleDownloadJson = () => {
    if (!syncPayload) return;
    const blob = new Blob([syncPayload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cricketlive-sync-${activeTournamentId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="comic-card-blue bg-[#0284c7] comic-halftone-blue p-5 text-white flex items-center gap-3">
        <span className="w-12 h-12 rounded-2xl bg-[#FEF08A] text-slate-950 border-2 border-black flex items-center justify-center shadow-[3px_3px_0px_#000]">
          <ComicIcon name="settings" size={26} />
        </span>
        <div>
          <h2 className="font-comic text-2xl uppercase">PLATFORM SETTINGS & CRICKETLIVE BRIDGE</h2>
          <p className="font-bebas text-sm text-cyan-100">
            APPEARANCE • SOUND FX • SAAS PLAN • 1-CLICK CRICKETLIVE SYNC CONTRACT
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="comic-card-yellow bg-[#FEF08A] dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
          <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
            THEME & AUDIO PREFERENCES
          </h3>
          <p className="text-xs font-bold">
            Current Theme: <span className="uppercase">{theme}</span> (matches CricketLive light comic canvas & dark navy theme).
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="comic-button px-4 py-2 rounded-xl bg-white text-slate-950 font-comic text-xs"
            >
              SWITCH TO {theme === 'dark' ? 'LIGHT MODE' : 'DARK MODE'}
            </button>
            <button
              type="button"
              onClick={handleToggleSound}
              className={`comic-button px-4 py-2 rounded-xl font-comic text-xs ${
                soundOn ? 'bg-[#4ade80] text-slate-950' : 'bg-rose-500 text-white'
              }`}
            >
              GAVEL & BID AUDIO: {soundOn ? 'ON' : 'MUTED'}
            </button>
          </div>
        </div>

        <div className="comic-card-green bg-[#86efac] dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
          <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
            COMMERCIAL SAAS & CRICKETLIVE SYNC
          </h3>
          <p className="text-xs font-bold">
            Active Plan: <span className="uppercase">{activeOrg?.plan_id || 'FREE'}</span>
          </p>
          <p className="text-xs">
            Integration Endpoint:{' '}
            <code className="px-1.5 py-0.5 rounded bg-white text-slate-950 border border-black font-mono text-[11px]">
              /api/v1/integration/tournaments/{activeTournamentId || ':id'}
            </code>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!activeTournamentId || loadingSync}
              onClick={handlePreviewCricketLiveExport}
              className="comic-button px-4 py-2 rounded-xl bg-[#0284c7] text-white font-comic text-xs"
            >
              {loadingSync ? 'FETCHING...' : '1-CLICK CRICKETLIVE EXPORT PREVIEW'}
            </button>
            {syncPayload && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(syncPayload);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="comic-button px-3 py-2 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs"
                >
                  {copied ? 'COPIED!' : 'COPY JSON'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="comic-button px-3 py-2 rounded-xl bg-white text-slate-950 font-comic text-xs"
                >
                  DOWNLOAD .JSON
                </button>
              </>
            )}
          </div>
          {syncPayload && (
            <pre className="p-3 rounded-xl bg-slate-950 text-emerald-300 border-2 border-black text-[11px] font-mono max-h-52 overflow-auto">
              {syncPayload}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
