'use client';

import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { ComicIcon } from './ComicIcons';

interface ShareLedModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
  sessionTitle?: string;
}

export function ShareLedModal({
  isOpen,
  onClose,
  sessionId,
  sessionTitle,
}: ShareLedModalProps) {
  const [themeMode, setThemeMode] = useState<'arena' | 'comic'>('arena');
  const [showStats, setShowStats] = useState(true);
  const [showPurses, setShowPurses] = useState(true);
  const [enableAudio, setEnableAudio] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://cricket-auction-olive.vercel.app';

  const ledUrl = `${origin}/live/${sessionId}?theme=${themeMode}&stats=${showStats ? '1' : '0'}&purses=${showPurses ? '1' : '0'}&sound=${enableAudio ? '1' : '0'}`;
  const overlayUrl = `${origin}/live/${sessionId}/overlay`;

  useEffect(() => {
    if (!isOpen || !sessionId) return;
    QRCode.toDataURL(ledUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [isOpen, sessionId, ledUrl]);

  if (!isOpen) return null;

  const copyText = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-xs">
      <div className="bg-[#FEF08A] dark:bg-slate-900 comic-halftone-yellow dark:bg-none border-t-3 sm:border-3 border-black rounded-t-3xl sm:rounded-3xl w-full max-w-xl p-5 sm:p-6 shadow-[0_-4px_0px_#000] sm:shadow-[8px_8px_0px_#000] space-y-4 text-slate-950 dark:text-white max-h-[92dvh] overflow-y-auto safe-bottom">
        <div className="w-12 h-1.5 bg-black/30 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between pb-3 border-b-2 border-black dark:border-slate-700">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#0284c7] text-white border-2 border-black flex items-center justify-center shadow-[2px_2px_0px_#000]">
              <ComicIcon name="projector" size={20} />
            </span>
            <div>
              <h3 className="font-comic text-xl uppercase leading-none">
                SHARE LED SCREEN / PROJECTOR DISPLAY
              </h3>
              <p className="font-bebas text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                {sessionTitle || 'LIVE VENUE BROADCAST'} • REAL-TIME ZERO-REFRESH DISPLAY
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border-2 border-black font-comic text-sm hover:bg-rose-500 hover:text-white shadow-[2px_2px_0px_#000]"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
          {/* QR Code for instant venue tablet/TV pairing */}
          <div className="sm:col-span-5 flex flex-col items-center p-3 rounded-2xl bg-white border-3 border-black shadow-[4px_4px_0px_#000]">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="LED Screen QR Code" className="w-40 h-40 rounded-lg" />
            ) : (
              <div className="w-40 h-40 flex items-center justify-center font-bebas text-xs text-slate-500">
                GENERATING QR...
              </div>
            )}
            <span className="font-comic text-[11px] text-slate-950 mt-1.5 uppercase">
              SCAN ON PROJECTOR / SMART TV
            </span>
          </div>

          {/* Display Customization Toggles */}
          <div className="sm:col-span-7 space-y-2.5 text-xs">
            <div>
              <label className="block font-comic text-[11px] uppercase mb-1">Display Visual Mode</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setThemeMode('arena')}
                  className={`py-2 px-3 rounded-xl border-2 border-black font-comic text-xs ${
                    themeMode === 'arena' ? 'bg-[#0284c7] text-white' : 'bg-white text-slate-950'
                  }`}
                >
                  DARK ARENA LED
                </button>
                <button
                  type="button"
                  onClick={() => setThemeMode('comic')}
                  className={`py-2 px-3 rounded-xl border-2 border-black font-comic text-xs ${
                    themeMode === 'comic' ? 'bg-[#0284c7] text-white' : 'bg-white text-slate-950'
                  }`}
                >
                  HIGH-CONTRAST POP
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black font-bold">
              <input type="checkbox" checked={showStats} onChange={(e) => setShowStats(e.target.checked)} />
              <span>Show Player Stats & Career Figures</span>
            </label>
            <label className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black font-bold">
              <input type="checkbox" checked={showPurses} onChange={(e) => setShowPurses(e.target.checked)} />
              <span>Show Franchise Purses & Squad Ticker</span>
            </label>
            <label className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black font-bold">
              <input type="checkbox" checked={enableAudio} onChange={(e) => setEnableAudio(e.target.checked)} />
              <span>Enable Gavel Slam & Bid Sound FX</span>
            </label>
          </div>
        </div>

        {/* Shareable Venue Link */}
        <div className="space-y-2">
          <label className="block font-comic text-[11px] uppercase">
            Live Projector / LED Screen URL (Read-Only Public)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={ledUrl}
              className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => copyText(ledUrl, 'led')}
              className="comic-button px-3.5 py-2 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-xs shrink-0"
            >
              {copiedKey === 'led' ? 'COPIED!' : 'COPY'}
            </button>
            <a
              href={ledUrl}
              target="_blank"
              rel="noreferrer"
              className="comic-button px-3.5 py-2 rounded-xl bg-[#0284c7] text-white font-comic text-xs shrink-0 flex items-center"
            >
              LAUNCH
            </a>
          </div>
        </div>

        {/* OBS / YouTube Stream Chroma Overlay URL */}
        <div className="space-y-1.5 pt-1 border-t-2 border-black/20">
          <label className="block font-comic text-[11px] uppercase">
            OBS / Live Stream Broadcast Overlay (Transparent / Chroma-Ready)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={overlayUrl}
              className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-black text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => copyText(overlayUrl, 'obs')}
              className="comic-button px-3 py-1.5 rounded-xl bg-cyan-200 text-slate-950 font-comic text-xs shrink-0"
            >
              {copiedKey === 'obs' ? 'COPIED!' : 'COPY OBS'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
