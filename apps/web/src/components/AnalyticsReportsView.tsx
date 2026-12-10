'use client';

import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { formatAuctionCurrency, type CurrencyConfig } from '@auction/engine';
import type { RegistrationWithPlayer, TeamRow } from '@/lib/auction-api';
import { supabase } from '@/lib/supabase';
import { ComicIcon } from './ComicIcons';

interface SaleRecord {
  id: string;
  sold_price: number;
  sale_type: string;
  sold_at: string;
  is_reversed: boolean;
  player: { full_name: string; primary_role: string; player_origin: string } | null;
  team: { name: string; short_code: string } | null;
}

interface AuditLogRow {
  id: string;
  action: string;
  entity_type: string;
  actor_role: string | null;
  created_at: string;
}

interface AnalyticsReportsViewProps {
  tournamentId: string;
  tournamentName: string;
  teams: TeamRow[];
  registrations: RegistrationWithPlayer[];
  currency: CurrencyConfig;
}

export function AnalyticsReportsView({
  tournamentId,
  tournamentName,
  teams,
  registrations,
  currency,
}: AnalyticsReportsViewProps) {
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [bidHistory, setBidHistory] = useState<
    { amount: number; bid_source: string; status: string; created_at: string; player: { full_name: string } | null; team: { short_code: string } | null }[]
  >([]);

  useEffect(() => {
    if (!tournamentId) return;
    supabase
      .from('auction_sales')
      .select('id, sold_price, sale_type, sold_at, is_reversed, player:auction_players(full_name, primary_role, player_origin), team:auction_teams(name, short_code)')
      .eq('tournament_id', tournamentId)
      .order('sold_at', { ascending: false })
      .then(({ data }) => {
        if (data) setSales(data as unknown as SaleRecord[]);
      });

    supabase
      .from('auction_audit_logs')
      .select('id, action, entity_type, actor_role, created_at')
      .eq('tournament_id', tournamentId)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (data) setAuditLogs(data as AuditLogRow[]);
      });

    supabase
      .from('auction_sessions')
      .select('id')
      .eq('tournament_id', tournamentId)
      .then(async ({ data: sRows }) => {
        const sIds = (sRows || []).map((s) => s.id);
        if (sIds.length === 0) return;
        const { data: bRows } = await supabase
          .from('auction_bids')
          .select('amount, bid_source, status, created_at, player:auction_players(full_name), team:auction_teams(short_code)')
          .in('session_id', sIds)
          .order('created_at', { ascending: false })
          .limit(500);
        if (bRows) setBidHistory(bRows as unknown as typeof bidHistory);
      });
  }, [tournamentId]);

  const metrics = useMemo(() => {
    const activeSales = sales.filter(
      (s) => !s.is_reversed && (s.sale_type === 'auction' || s.sale_type === 'rtm' || s.sale_type === 'retained')
    );
    const prices = activeSales.map((s) => Number(s.sold_price));
    const totalSpend = teams.reduce((acc, t) => acc + Number(t.total_spent), 0);
    const highest = prices.length ? Math.max(...prices) : 0;
    const lowest = prices.length ? Math.min(...prices) : 0;
    const avg = prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : 0;
    const soldCount = registrations.filter((r) => r.status === 'sold' || r.status === 'retained').length;
    const unsoldCount = registrations.filter((r) => r.status === 'unsold').length;
    const domesticSold = activeSales.filter((s) => s.player?.player_origin === 'domestic').length;
    const overseasSold = activeSales.filter((s) => s.player?.player_origin === 'overseas').length;

    return {
      totalPlayers: registrations.length,
      soldCount,
      unsoldCount,
      totalSpend,
      highest,
      lowest,
      avg,
      domesticSold,
      overseasSold,
    };
  }, [sales, teams, registrations]);

  const exportCsvOrExcel = (kind: 'csv' | 'xlsx') => {
    const summaryRows = sales.map((s) => ({
      Player: s.player?.full_name || 'Unknown',
      Role: s.player?.primary_role || '',
      Origin: s.player?.player_origin || '',
      Team: s.team?.name || 'UNSOLD',
      SaleType: s.sale_type,
      Price: Number(s.sold_price),
      Reversed: s.is_reversed ? 'YES' : 'NO',
      Timestamp: s.sold_at,
    }));

    const teamRows = teams.map((t) => ({
      Team: t.name,
      Code: t.short_code,
      InitialBudget: Number(t.initial_budget),
      Spent: Number(t.total_spent),
      RemainingPurse: Number(t.remaining_purse),
      MinSquad: t.min_squad_size,
      MaxSquad: t.max_squad_size,
      MaxOverseas: t.max_overseas,
    }));

    if (kind === 'csv') {
      const ws = XLSX.utils.json_to_sheet(summaryRows);
      const csv = XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tournamentName || 'auction'}-report.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const bidRows = bidHistory.map((b) => ({
      Player: b.player?.full_name || 'Unknown',
      Team: b.team?.short_code || 'TEAM',
      Amount: Number(b.amount),
      Source: b.bid_source,
      Status: b.status,
      Timestamp: b.created_at,
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Player Sales');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(teamRows), 'Team Purses');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bidRows), 'Bidding History');
    XLSX.writeFile(wb, `${tournamentName || 'auction'}-report.xlsx`);
  };

  const exportPdf = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(`${tournamentName || 'Cricket Auction'} — Official Report`, 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Total Players: ${metrics.totalPlayers} | Sold: ${metrics.soldCount} | Unsold: ${metrics.unsoldCount} | Total Spend: ${formatAuctionCurrency(metrics.totalSpend, currency)}`,
      14,
      26
    );
    let y = 36;
    doc.setFontSize(11);
    doc.text('Franchise Purse Summary:', 14, y);
    y += 7;
    teams.forEach((t) => {
      doc.setFontSize(9);
      doc.text(
        `${t.name} (${t.short_code}) — Spent: ${formatAuctionCurrency(Number(t.total_spent), currency)} | Remaining: ${formatAuctionCurrency(Number(t.remaining_purse), currency)}`,
        14,
        y
      );
      y += 6;
    });
    y += 5;
    doc.setFontSize(11);
    doc.text('Recent Player Sales:', 14, y);
    y += 7;
    sales.slice(0, 25).forEach((s) => {
      if (y > 280) {
        doc.addPage();
        y = 18;
      }
      doc.setFontSize(9);
      doc.text(
        `${s.player?.full_name || 'Player'} -> ${s.team?.short_code || s.sale_type.toUpperCase()} (${formatAuctionCurrency(Number(s.sold_price), currency)})`,
        14,
        y
      );
      y += 5.5;
    });
    doc.save(`${tournamentName || 'auction'}-report.pdf`);
  };

  const maxTeamBudget = Math.max(1, ...teams.map((t) => Number(t.initial_budget)));

  return (
    <div className="space-y-6">
      <div className="comic-card-cyan bg-[#22d3ee] comic-halftone-cyan p-5 text-slate-950 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-[#FEF08A] border-2 border-black flex items-center justify-center shadow-[3px_3px_0px_#000]">
            <ComicIcon name="analytics" size={26} />
          </span>
          <div>
            <h2 className="font-comic text-2xl uppercase">ANALYTICS, REPORTS & AUDIT TRAIL</h2>
            <p className="font-bebas text-sm text-slate-800">
              PURSE UTILISATION • SALE RECORDS • PDF / EXCEL / CSV EXPORTS
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportPdf}
            className="comic-button px-3.5 py-2 rounded-xl bg-rose-500 text-white font-comic text-xs"
          >
            EXPORT PDF
          </button>
          <button
            type="button"
            onClick={() => exportCsvOrExcel('xlsx')}
            className="comic-button px-3.5 py-2 rounded-xl bg-[#4ade80] text-slate-950 font-comic text-xs"
          >
            EXPORT EXCEL
          </button>
          <button
            type="button"
            onClick={() => exportCsvOrExcel('csv')}
            className="comic-button px-3.5 py-2 rounded-xl bg-[#FEF08A] text-slate-950 font-comic text-xs"
          >
            EXPORT CSV
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="comic-card-yellow bg-[#FEF08A] p-4 text-slate-950">
          <span className="font-bebas text-xs uppercase text-slate-700">SOLD / UNSOLD / TOTAL</span>
          <p className="font-comic text-2xl">
            {metrics.soldCount} / {metrics.unsoldCount} / {metrics.totalPlayers}
          </p>
        </div>
        <div className="comic-card-green bg-[#86efac] p-4 text-slate-950">
          <span className="font-bebas text-xs uppercase text-slate-700">HIGHEST PURCHASE</span>
          <p className="font-mono font-black text-2xl">{formatAuctionCurrency(metrics.highest, currency)}</p>
        </div>
        <div className="comic-card-orange bg-[#fdba74] p-4 text-slate-950">
          <span className="font-bebas text-xs uppercase text-slate-700">AVERAGE SALE PRICE</span>
          <p className="font-mono font-black text-2xl">{formatAuctionCurrency(metrics.avg, currency)}</p>
        </div>
        <div className="comic-card-blue bg-[#0284c7] p-4 text-white">
          <span className="font-bebas text-xs uppercase text-cyan-100">DOMESTIC / OVERSEAS SOLD</span>
          <p className="font-comic text-2xl">
            {metrics.domesticSold} DOM / {metrics.overseasSold} OS
          </p>
        </div>
      </div>

      {/* Custom SVG Team Purse Utilisation Chart (CricketLive Style) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 comic-card-lavender bg-[#e0e7ff] dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
          <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
            TEAM EXPENDITURE VS INITIAL BUDGET
          </h3>
          {teams.length === 0 ? (
            <p className="font-bebas text-sm text-slate-600">NO TEAM DATA AVAILABLE.</p>
          ) : (
            <svg viewBox="0 0 560 220" className="w-full h-56 bg-white dark:bg-slate-800 rounded-2xl border-2 border-black p-2">
              {teams.slice(0, 8).map((t, idx) => {
                const barWidth = 44;
                const gap = 22;
                const x = 25 + idx * (barWidth + gap);
                const spentRatio = Number(t.total_spent) / maxTeamBudget;
                const barH = Math.max(4, Math.round(spentRatio * 145));
                const y = 175 - barH;
                return (
                  <g key={t.id}>
                    <rect x={x} y={30} width={barWidth} height={145} rx={6} fill="#e2e8f0" stroke="#000" strokeWidth={1.5} />
                    <rect x={x} y={y} width={barWidth} height={barH} rx={6} fill={t.primary_color || '#0284c7'} stroke="#000" strokeWidth={2} />
                    <text x={x + barWidth / 2} y={196} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0f172a">
                      {t.short_code}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Immutable Audit Logs */}
        <div className="lg:col-span-5 comic-card-yellow bg-white dark:bg-slate-900 p-5 text-slate-950 dark:text-white space-y-3">
          <h3 className="font-comic text-lg uppercase border-b-2 border-black dark:border-slate-700 pb-2">
            PROTECTED AUDIT LOGS ({auditLogs.length})
          </h3>
          <div className="max-h-56 overflow-y-auto space-y-1.5 text-xs">
            {auditLogs.length === 0 ? (
              <p className="font-bebas text-sm text-slate-500">NO AUDIT EVENTS RECORDED YET.</p>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-black/20 flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-comic text-xs">{log.action}</span>
                    <span className="block font-bebas text-[10px] text-slate-500">
                      {log.entity_type} • {log.actor_role || 'system'}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(log.created_at).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
