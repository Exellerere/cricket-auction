'use client';

import * as XLSX from 'xlsx';
import { supabase } from './supabase';
import {
  buildDuplicateFingerprint,
  type PlayerCategoryRow,
  type RegistrationWithPlayer,
} from './auction-api';

export interface ParsedSpreadsheetPlayer {
  full_name: string;
  age: number | null;
  nationality: string;
  batting_style: 'right' | 'left';
  bowling_style: string;
  primary_role: 'batsman' | 'bowler' | 'all_rounder' | 'wicketkeeper';
  is_wicketkeeper: boolean;
  player_origin: 'domestic' | 'overseas';
  category_name: string;
  base_price: number;
  previous_teams: string[];
  duplicate: boolean;
}

export interface BulkImportResult {
  importedCount: number;
  skippedDuplicates: number;
  createdCategories: string[];
}

function normalizeHeaderKey(k: string): string {
  return k.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Parses numeric prices and human shorthand like "2 Cr", "50L", "20,00,000", "$250K".
 */
export function parseFlexiblePrice(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, raw);
  }
  const str = String(raw ?? '').trim();
  if (!str) return fallback;

  const cleaned = str.replace(/[₹$£,\s]/g, '').toLowerCase();
  const crMatch = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)cr(?:ore|ores)?$/);
  if (crMatch) return Math.round(parseFloat(crMatch[1]) * 10_000_000);

  const lakhMatch = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)l(?:akh|akhs)?$/);
  if (lakhMatch) return Math.round(parseFloat(lakhMatch[1]) * 100_000);

  const kMatch = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)k$/);
  if (kMatch) return Math.round(parseFloat(kMatch[1]) * 1_000);

  const mMatch = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)m$/);
  if (mMatch) return Math.round(parseFloat(mMatch[1]) * 1_000_000);

  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

export async function parsePlayersSpreadsheet(
  file: File,
  existingRegistrations: RegistrationWithPlayer[],
  categories: PlayerCategoryRow[],
  defaultBasePrice = 2000000
): Promise<ParsedSpreadsheetPlayer[]> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const existingFps = new Set(
    existingRegistrations.map((r) => r.player.duplicate_fingerprint).filter(Boolean)
  );
  const catLookup = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
  const parsed: ParsedSpreadsheetPlayer[] = [];

  for (const rawRow of rawRows) {
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      norm[normalizeHeaderKey(k)] = v;
    }

    const full_name = String(
      norm.fullname || norm.playername || norm.name || norm.player || ''
    ).trim();
    if (!full_name) continue;

    const nationality = String(
      norm.nationality || norm.country || norm.nation || 'India'
    ).trim() || 'India';

    const ageRaw = norm.age;
    const ageNum = ageRaw !== '' && Number.isFinite(Number(ageRaw)) ? Number(ageRaw) : null;
    const fp = buildDuplicateFingerprint(full_name, nationality, ageNum);
    const isDup = existingFps.has(fp);
    existingFps.add(fp);

    const roleRaw = String(
      norm.primaryrole || norm.role || norm.playingrole || 'batsman'
    ).toLowerCase();
    const primary_role: ParsedSpreadsheetPlayer['primary_role'] = roleRaw.includes('keep') || roleRaw === 'wk'
      ? 'wicketkeeper'
      : roleRaw.includes('all')
      ? 'all_rounder'
      : roleRaw.includes('bowl')
      ? 'bowler'
      : 'batsman';

    const catRaw = String(norm.category || norm.set || norm.tier || categories[0]?.name || 'Standard').trim() || 'Standard';
    const matchedCat = catLookup.get(catRaw.toLowerCase());
    const base_price = parseFlexiblePrice(
      norm.baseprice ?? norm.price ?? norm.reserveprice,
      matchedCat?.default_base_price ?? defaultBasePrice
    );

    const originRaw = String(norm.origin || norm.playerorigin || norm.classification || '').toLowerCase();
    const player_origin: 'domestic' | 'overseas' =
      originRaw.includes('overseas') || originRaw === 'os' || originRaw.includes('foreign')
        ? 'overseas'
        : originRaw.includes('domestic')
        ? 'domestic'
        : nationality.toLowerCase() !== 'india'
        ? 'overseas'
        : 'domestic';

    const battingRaw = String(norm.battingstyle || norm.batting || norm.bat || 'right').toLowerCase();
    const batting_style: 'right' | 'left' = battingRaw.includes('left') || battingRaw === 'lhb' ? 'left' : 'right';

    const bowling_style = String(norm.bowlingstyle || norm.bowling || norm.bowl || 'medium').trim() || 'medium';
    const wkRaw = String(norm.iswicketkeeper || norm.wicketkeeper || norm.wk || '').toLowerCase();
    const is_wicketkeeper = primary_role === 'wicketkeeper' || wkRaw === 'true' || wkRaw === 'yes' || wkRaw === '1';

    const prevRaw = String(norm.previousteams || norm.prevteams || norm.teams || '').trim();
    const previous_teams = prevRaw
      ? prevRaw.split(/[,;|]/).map((s) => s.trim()).filter(Boolean)
      : [];

    parsed.push({
      full_name,
      age: ageNum,
      nationality,
      batting_style,
      bowling_style,
      primary_role,
      is_wicketkeeper,
      player_origin,
      category_name: matchedCat?.name || catRaw,
      base_price,
      previous_teams,
      duplicate: isDup,
    });
  }

  return parsed;
}

export async function commitParsedPlayersBatch(params: {
  orgId: string;
  tournamentId: string;
  parsedPlayers: ParsedSpreadsheetPlayer[];
  existingCategories: PlayerCategoryRow[];
}): Promise<BulkImportResult> {
  const fresh = params.parsedPlayers.filter((p) => !p.duplicate);
  const skippedDuplicates = params.parsedPlayers.length - fresh.length;
  if (fresh.length === 0) {
    return { importedCount: 0, skippedDuplicates, createdCategories: [] };
  }

  // Ensure any new category names from Excel exist
  const catMap = new Map(params.existingCategories.map((c) => [c.name.toLowerCase(), c]));
  const missingCats: { name: string; defaultPrice: number }[] = [];
  for (const p of fresh) {
    const key = p.category_name.toLowerCase();
    if (!catMap.has(key) && !missingCats.some((m) => m.name.toLowerCase() === key)) {
      missingCats.push({ name: p.category_name, defaultPrice: p.base_price });
    }
  }

  const createdCategories: string[] = [];
  if (missingCats.length > 0) {
    const { data: insertedCats, error: catErr } = await supabase
      .from('auction_player_categories')
      .insert(
        missingCats.map((mc, i) => ({
          tournament_id: params.tournamentId,
          name: mc.name,
          sort_order: params.existingCategories.length + i + 1,
          default_base_price: mc.defaultPrice,
          badge_color: '#FEF08A',
        }))
      )
      .select();
    if (catErr) throw new Error(catErr.message);
    for (const c of (insertedCats || []) as PlayerCategoryRow[]) {
      catMap.set(c.name.toLowerCase(), c);
      createdCategories.push(c.name);
    }
  }

  // Check existing players in org by fingerprint
  const fps = fresh.map((p) => buildDuplicateFingerprint(p.full_name, p.nationality, p.age));
  const { data: existingOrgPlayers } = await supabase
    .from('auction_players')
    .select('id, duplicate_fingerprint')
    .eq('org_id', params.orgId)
    .in('duplicate_fingerprint', fps);

  const fpToId = new Map<string, string>();
  for (const row of existingOrgPlayers || []) {
    if (row.duplicate_fingerprint) fpToId.set(row.duplicate_fingerprint, row.id);
  }

  const toInsertPlayers = fresh
    .filter((p) => !fpToId.has(buildDuplicateFingerprint(p.full_name, p.nationality, p.age)))
    .map((p) => ({
      org_id: params.orgId,
      full_name: p.full_name,
      age: p.age,
      nationality: p.nationality,
      batting_style: p.batting_style,
      bowling_style: p.bowling_style,
      primary_role: p.primary_role,
      is_wicketkeeper: p.is_wicketkeeper,
      player_origin: p.player_origin,
      previous_teams: p.previous_teams,
      stats: {},
      duplicate_fingerprint: buildDuplicateFingerprint(p.full_name, p.nationality, p.age),
    }));

  if (toInsertPlayers.length > 0) {
    const { data: insertedPlayers, error: pErr } = await supabase
      .from('auction_players')
      .insert(toInsertPlayers)
      .select('id, duplicate_fingerprint');
    if (pErr) throw new Error(pErr.message);
    for (const row of insertedPlayers || []) {
      if (row.duplicate_fingerprint) fpToId.set(row.duplicate_fingerprint, row.id);
    }
  }

  const regRows = fresh.map((p, idx) => {
    const fp = buildDuplicateFingerprint(p.full_name, p.nationality, p.age);
    const cat = catMap.get(p.category_name.toLowerCase());
    return {
      org_id: params.orgId,
      tournament_id: params.tournamentId,
      player_id: fpToId.get(fp)!,
      category_id: cat?.id || null,
      category_name: cat?.name || p.category_name,
      base_price: p.base_price,
      status: 'upcoming',
      manual_order_index: idx + 1,
    };
  });

  const { error: rErr } = await supabase
    .from('auction_player_registrations')
    .upsert(regRows, { onConflict: 'tournament_id,player_id' });
  if (rErr) throw new Error(rErr.message);

  return {
    importedCount: fresh.length,
    skippedDuplicates,
    createdCategories,
  };
}

export function downloadPlayersExcelTemplate() {
  const ws = XLSX.utils.json_to_sheet([
    {
      'Player Name': 'Virat Sharma',
      Age: 26,
      Nationality: 'India',
      'Batting Style': 'right',
      'Bowling Style': 'medium',
      Role: 'batsman',
      Origin: 'domestic',
      Category: 'Marquee',
      'Base Price': '2 Cr',
      'Previous Teams': 'RCB, Delhi',
    },
    {
      'Player Name': 'Liam Carter',
      Age: 28,
      Nationality: 'Australia',
      'Batting Style': 'left',
      'Bowling Style': 'fast',
      Role: 'all_rounder',
      Origin: 'overseas',
      Category: 'Category A',
      'Base Price': '50 L',
      'Previous Teams': 'MI',
    },
    {
      'Player Name': 'Rohan Kulkarni',
      Age: 22,
      Nationality: 'India',
      'Batting Style': 'right',
      'Bowling Style': 'leg_break',
      Role: 'wicketkeeper',
      Origin: 'domestic',
      Category: 'Uncapped',
      'Base Price': 1000000,
      'Previous Teams': '',
    },
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Players');
  XLSX.writeFile(wb, 'cricket-auction-players-template.xlsx');
}
