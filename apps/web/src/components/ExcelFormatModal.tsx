'use client';

import React, { useState } from 'react';
import {
  PLAYERS_TEMPLATE_COLUMNS,
  PLAYERS_TEMPLATE_ROWS,
  buildPlayersTemplateWorkbook,
  buildPlayersTsvText,
  downloadBlobSafely,
  downloadPlayersCsvSafely,
  shareOrDownloadWorkbook,
  workbookToXlsxBlob,
} from '@/lib/excel-share';
import { ComicIcon } from './ComicIcons';

interface ExcelFormatModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ExcelFormatModal({ isOpen, onClose }: ExcelFormatModalProps) {
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleShareXlsx = async () => {
    const wb = buildPlayersTemplateWorkbook();
    const res = await shareOrDownloadWorkbook({
      workbook: wb,
      filename: 'cricket-auction-players-template.xlsx',
      title: 'Cricket Auction — Player XL Table Format',
      text: 'Fill in player rows in this Excel template and upload it directly into PitchPulse Auction.',
    });
    setFeedback(res.message);
  };

  const handleDownloadXlsx = () => {
    const wb = buildPlayersTemplateWorkbook();
    const blob = workbookToXlsxBlob(wb);
    downloadBlobSafely(blob, 'cricket-auction-players-template.xlsx');
    setFeedback('Downloaded cricket-auction-players-template.xlsx.');
  };

  const handleDownloadCsv = () => {
    downloadPlayersCsvSafely();
    setFeedback('Downloaded cricket-auction-players-template.csv.');
  };

  const handleCopyTsv = async () => {
    const tsv = buildPlayersTsvText();
    try {
      await navigator.clipboard.writeText(tsv);
      setFeedback('Copied Excel table headers + sample rows! Paste directly into Excel or Google Sheets.');
    } catch {
      setFeedback('Clipboard unavailable in this browser — use Download .CSV or .XLSX instead.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Player Excel Table Format"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-xs"
    >
      <div className="bg-[#FEF08A] dark:bg-slate-900 comic-halftone-yellow dark:bg-none border-t-3 sm:border-3 border-black rounded-t-3xl sm:rounded-3xl w-full max-w-4xl p-5 sm:p-6 shadow-[0_-4px_0px_#000] sm:shadow-[8px_8px_0px_#000] space-y-4 text-slate-950 dark:text-white max-h-[92dvh] overflow-y-auto safe-bottom">
        <div className="w-12 h-1.5 bg-black/30 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-3 pb-3 border-b-2 border-black dark:border-slate-700">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-[#4ade80] text-slate-950 border-2 border-black flex items-center justify-center shadow-[2px_2px_0px_#000]">
              <ComicIcon name="reports" size={22} />
            </span>
            <div>
              <h3 className="font-comic text-xl uppercase leading-none">
                PLAYER XL TABLE FORMAT (.XLSX / .CSV)
              </h3>
              <p className="font-bebas text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                SHARE WITH TEAM CAPTAINS OR DOWNLOAD BLANK TEMPLATE — ZERO REDIRECTS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border-2 border-black font-comic text-sm hover:bg-rose-500 hover:text-white shadow-[2px_2px_0px_#000]"
            aria-label="Close Excel format modal"
          >
            ✕
          </button>
        </div>

        {feedback && (
          <div className="p-2.5 rounded-xl bg-[#4ade80] text-slate-950 border-2 border-black font-bold text-xs shadow-[2px_2px_0px_#000]">
            {feedback}
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={handleShareXlsx}
            className="comic-button py-2.5 px-3 rounded-xl bg-[#0284c7] hover:bg-sky-500 text-white font-comic text-xs uppercase"
          >
            SHARE .XLSX FILE
          </button>
          <button
            type="button"
            onClick={handleDownloadXlsx}
            className="comic-button py-2.5 px-3 rounded-xl bg-[#4ade80] hover:bg-emerald-300 text-slate-950 font-comic text-xs uppercase"
          >
            DOWNLOAD .XLSX
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="comic-button py-2.5 px-3 rounded-xl bg-[#67e8f9] hover:bg-cyan-200 text-slate-950 font-comic text-xs uppercase"
          >
            DOWNLOAD .CSV
          </button>
          <button
            type="button"
            onClick={handleCopyTsv}
            className="comic-button py-2.5 px-3 rounded-xl bg-white hover:bg-amber-100 text-slate-950 font-comic text-xs uppercase"
          >
            COPY XL TABLE
          </button>
        </div>

        {/* Live Excel Table Preview */}
        <div className="rounded-2xl bg-white dark:bg-slate-800 border-2 border-black p-3 space-y-2">
          <p className="font-comic text-xs uppercase text-slate-800 dark:text-amber-300">
            EXACT SPREADSHEET COLUMNS & SAMPLE ROWS
          </p>
          <div className="overflow-x-auto border-2 border-black rounded-xl">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead>
                <tr className="bg-amber-200 dark:bg-slate-700 text-slate-950 dark:text-white border-b-2 border-black">
                  {PLAYERS_TEMPLATE_COLUMNS.map((col) => (
                    <th key={col.key} className="px-2.5 py-2 font-comic whitespace-nowrap border-r border-black/20">
                      {col.key}
                      {col.required && <span className="text-rose-600 ml-0.5">*</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/15 dark:divide-slate-700">
                {PLAYERS_TEMPLATE_ROWS.map((row, idx) => (
                  <tr key={idx} className="hover:bg-cyan-50 dark:hover:bg-slate-900">
                    {PLAYERS_TEMPLATE_COLUMNS.map((col) => (
                      <td
                        key={col.key}
                        className="px-2.5 py-1.5 font-mono font-bold whitespace-nowrap border-r border-black/10"
                      >
                        {String(row[col.key] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Column Formatting Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {PLAYERS_TEMPLATE_COLUMNS.map((col) => (
            <div
              key={col.key}
              className="p-2 rounded-xl bg-white/90 dark:bg-slate-800 border border-black/40 flex items-center justify-between gap-2"
            >
              <span className="font-comic text-[11px] shrink-0">{col.key}</span>
              <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300 text-right">
                {col.hint}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
