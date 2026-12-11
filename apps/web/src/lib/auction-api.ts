'use client';

import { supabase, isSupabaseConfigured } from './supabase';
import type {
  AuctionConfigRules,
  AuctionOrderMode,
  AuctionPlayerRegistration,
  BidSource,
} from '@auction/engine';
import { buildAuctionQueue } from '@auction/engine';

export interface OrganisationRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  primary_color: string | null;
  accent_color: string | null;
  plan_id: string;
  billing_email: string | null;
  settings: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
}

export interface TournamentRow {
  id: string;
  org_id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  venue: string | null;
  city: string | null;
  start_date: string | null;
  end_date: string | null;
  status: 'draft' | 'registration_open' | 'auction_live' | 'completed' | 'archived';
  branding: Record<string, unknown>;
  settings: Record<string, unknown>;
  created_at: string;
}

export interface TeamRow {
  id: string;
  org_id: string;
  tournament_id: string;
  name: string;
  short_code: string;
  logo_url: string | null;
  primary_color: string | null;
  initial_budget: number;
  remaining_purse: number;
  total_spent: number;
  min_squad_size: number;
  max_squad_size: number;
  max_overseas: number;
  rtm_remaining: number;
  category_limits: Record<string, { min?: number; max?: number }>;
}

export interface PlayerRow {
  id: string;
  org_id: string;
  full_name: string;
  photo_url: string | null;
  age: number | null;
  nationality: string;
  batting_style: 'right' | 'left';
  bowling_style: string | null;
  primary_role: 'batsman' | 'bowler' | 'all_rounder' | 'wicketkeeper';
  secondary_role: string | null;
  is_wicketkeeper: boolean;
  player_origin: 'domestic' | 'overseas';
  stats: Record<string, unknown>;
  previous_teams: string[];
  duplicate_fingerprint: string | null;
}

export interface PlayerCategoryRow {
  id: string;
  tournament_id: string;
  name: string;
  sort_order: number;
  default_base_price: number;
  min_required_per_team: number;
  max_allowed_per_team: number | null;
  badge_color: string;
}

export interface RegistrationWithPlayer {
  id: string;
  org_id: string;
  tournament_id: string;
  player_id: string;
  category_id: string | null;
  category_name: string;
  base_price: number;
  status: 'upcoming' | 'in_auction' | 'sold' | 'unsold' | 'withdrawn' | 'retained' | 'reopened';
  manual_order_index: number | null;
  retained_team_id: string | null;
  retained_price: number | null;
  player: PlayerRow;
}

export interface AuctionConfigRow {
  id: string;
  org_id: string;
  tournament_id: string;
  auction_name: string;
  format: 'traditional' | 'auctioneer_led' | 'team_rep_live' | 'mock';
  currency_code: string;
  currency_symbol: string;
  currency_notation: 'indian_cr_lakh' | 'compact' | 'standard';
  default_base_price: number;
  default_team_purse: number;
  increment_mode: 'flat' | 'tiered';
  min_bid_increment: number;
  increment_tiers: { upToAmount: number | null; increment: number }[];
  max_bid_cap: number | null;
  timer_seconds: number;
  reset_on_bid_seconds: number;
  warning_threshold_seconds: number;
  allow_team_rep_bidding: boolean;
  allow_rtm: boolean;
  max_rtm_per_team: number;
  allow_retentions: boolean;
  unsold_round_policy: 'single_reauction' | 'unlimited_reauction' | 'no_reauction';
  order_mode: AuctionOrderMode;
  enforce_min_squad_reserve: boolean;
}

export interface AuctionSessionRow {
  id: string;
  org_id: string;
  tournament_id: string;
  config_id: string;
  title: string;
  is_mock: boolean;
  status: 'draft' | 'live' | 'paused' | 'completed';
  round_number: number;
  current_queue_item_id: string | null;
  current_registration_id: string | null;
  current_player_id: string | null;
  current_bid_amount: number;
  current_highest_team_id: string | null;
  previous_bid_amount: number | null;
  previous_highest_team_id: string | null;
  bid_count: number;
  timer_expires_at: string | null;
  timer_paused_remaining_ms: number | null;
  version: number;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `item-${Date.now()}`
  );
}

export function buildDuplicateFingerprint(fullName: string, nationality: string, age?: number | null): string {
  return `${fullName.trim().toLowerCase().replace(/\s+/g, ' ')}|${nationality.trim().toLowerCase()}|${age ?? 'na'}`;
}

export function toEngineRules(cfg: AuctionConfigRow): AuctionConfigRules {
  return {
    auctionName: cfg.auction_name,
    format: cfg.format,
    currency: {
      code: (cfg.currency_code as AuctionConfigRules['currency']['code']) || 'INR',
      symbol: cfg.currency_symbol || '₹',
      notation: cfg.currency_notation || 'indian_cr_lakh',
    },
    defaultBasePrice: Number(cfg.default_base_price),
    defaultTeamPurse: Number(cfg.default_team_purse ?? 100000000),
    incrementMode: cfg.increment_mode || 'tiered',
    minBidIncrement: Number(cfg.min_bid_increment),
    incrementTiers: Array.isArray(cfg.increment_tiers) ? cfg.increment_tiers : [],
    maxBidCap: cfg.max_bid_cap !== null ? Number(cfg.max_bid_cap) : null,
    timerSeconds: Number(cfg.timer_seconds),
    resetOnBidSeconds: Number(cfg.reset_on_bid_seconds),
    warningThresholdSeconds: Number(cfg.warning_threshold_seconds),
    allowTeamRepBidding: Boolean(cfg.allow_team_rep_bidding),
    allowRtm: Boolean(cfg.allow_rtm),
    maxRtmPerTeam: Number(cfg.max_rtm_per_team),
    allowRetentions: Boolean(cfg.allow_retentions),
    unsoldRoundPolicy: cfg.unsold_round_policy,
    orderMode: cfg.order_mode,
    enforceMinSquadReserve: Boolean(cfg.enforce_min_squad_reserve),
  };
}

export async function uploadAuctionMedia(
  bucket: 'auction-org-logos' | 'auction-tournament-logos' | 'auction-team-logos' | 'auction-player-photos',
  pathPrefix: string,
  file: File
): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured');
  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const safeName = `${pathPrefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(safeName, file, {
    cacheControl: '3600',
    upsert: true,
  });
  if (error) throw new Error(error.message);
  const { data } = supabase.storage.from(bucket).getPublicUrl(safeName);
  return data.publicUrl;
}

// ── ORGANISATIONS ──
export async function fetchOrganisations(): Promise<OrganisationRow[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('auction_organisations')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as OrganisationRow[];
}

export async function createOrganisation(input: {
  name: string;
  description?: string;
  logo_url?: string;
  primary_color?: string;
  billing_email?: string;
}): Promise<OrganisationRow> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error('Please sign in first.');

  const slug = `${slugify(input.name)}-${Math.random().toString(36).slice(2, 6)}`;
  const { data: org, error } = await supabase
    .from('auction_organisations')
    .insert({
      name: input.name.trim(),
      slug,
      description: input.description?.trim() || null,
      logo_url: input.logo_url || null,
      primary_color: input.primary_color || '#0284c7',
      billing_email: input.billing_email?.trim() || userData.user?.email || null,
      created_by: userId,
    })
    .select()
    .single();

  if (error || !org) throw new Error(error?.message || 'Failed to create organisation');

  const { error: memberErr } = await supabase.from('auction_organisation_members').insert({
    org_id: org.id,
    user_id: userId,
    role: 'org_admin',
    invited_by: userId,
  });
  if (memberErr) throw new Error(memberErr.message);

  return org as OrganisationRow;
}

// ── TOURNAMENTS ──
export async function fetchTournaments(orgId?: string): Promise<TournamentRow[]> {
  if (!isSupabaseConfigured) return [];
  let q = supabase.from('auction_tournaments').select('*').order('created_at', { ascending: false });
  if (orgId) q = q.eq('org_id', orgId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data || []) as TournamentRow[];
}

export async function createTournament(input: {
  org_id: string;
  name: string;
  description?: string;
  venue?: string;
  city?: string;
  start_date?: string;
  end_date?: string;
  logo_url?: string;
}): Promise<TournamentRow> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error('Please sign in first.');

  const slug = `${slugify(input.name)}-${Math.random().toString(36).slice(2, 6)}`;
  const { data, error } = await supabase
    .from('auction_tournaments')
    .insert({
      org_id: input.org_id,
      name: input.name.trim(),
      slug,
      description: input.description?.trim() || null,
      venue: input.venue?.trim() || null,
      city: input.city?.trim() || null,
      start_date: input.start_date || null,
      end_date: input.end_date || null,
      logo_url: input.logo_url || null,
      status: 'registration_open',
      created_by: userId,
    })
    .select()
    .single();

  if (error || !data) throw new Error(error?.message || 'Failed to create tournament');

  // Seed default categories & default auction config
  const { error: catErr } = await supabase.from('auction_player_categories').insert([
    { tournament_id: data.id, name: 'Marquee', sort_order: 1, default_base_price: 10000000, badge_color: '#fde047' },
    { tournament_id: data.id, name: 'Category A', sort_order: 2, default_base_price: 5000000, badge_color: '#67e8f9' },
    { tournament_id: data.id, name: 'Category B', sort_order: 3, default_base_price: 2000000, badge_color: '#86efac' },
    { tournament_id: data.id, name: 'Uncapped', sort_order: 4, default_base_price: 1000000, badge_color: '#fdba74' },
  ]);
  if (catErr) throw new Error(catErr.message);

  const { error: cfgErr } = await supabase.from('auction_configurations').insert({
    org_id: input.org_id,
    tournament_id: data.id,
    auction_name: `${input.name.trim()} Main Auction`,
  });
  if (cfgErr) throw new Error(cfgErr.message);

  return data as TournamentRow;
}

/**
 * Safely ensures an organisation and tournament exist for the authenticated user,
 * reusing existing records before creating defaults so quick-starts never fail
 * or duplicate workspaces.
 */
export async function ensureWorkspaceInitialized(params: {
  activeOrgId?: string | null;
  tournamentId?: string | null;
  orgName?: string;
  tournamentName?: string;
}): Promise<{ orgId: string; trnId: string }> {
  let orgId = params.activeOrgId || '';
  if (!orgId) {
    const existingOrgs = await fetchOrganisations();
    if (existingOrgs.length > 0) {
      orgId = existingOrgs[0].id;
    } else {
      const createdOrg = await createOrganisation({
        name: params.orgName?.trim() || 'My Cricket League',
      });
      orgId = createdOrg.id;
    }
  }

  let trnId = params.tournamentId || '';
  if (!trnId) {
    const existingTrns = await fetchTournaments(orgId);
    if (existingTrns.length > 0) {
      trnId = existingTrns[0].id;
    } else {
      const createdTrn = await createTournament({
        org_id: orgId,
        name: params.tournamentName?.trim() || 'Season 1 Premier Cup',
      });
      trnId = createdTrn.id;
    }
  }

  return { orgId, trnId };
}

// ── TEAMS ──
export async function fetchTeams(tournamentId: string): Promise<TeamRow[]> {
  if (!isSupabaseConfigured || !tournamentId) return [];
  const { data, error } = await supabase
    .from('auction_teams')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('name', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []) as TeamRow[];
}

export async function createTeam(input: {
  org_id: string;
  tournament_id: string;
  name: string;
  short_code: string;
  logo_url?: string;
  primary_color?: string;
  initial_budget: number;
  min_squad_size: number;
  max_squad_size: number;
  max_overseas: number;
  rtm_remaining?: number;
  category_limits?: Record<string, { min?: number; max?: number }>;
}): Promise<TeamRow> {
  const { data, error } = await supabase
    .from('auction_teams')
    .insert({
      org_id: input.org_id,
      tournament_id: input.tournament_id,
      name: input.name.trim(),
      short_code: input.short_code.trim().toUpperCase().slice(0, 5),
      logo_url: input.logo_url || null,
      primary_color: input.primary_color || '#0284c7',
      initial_budget: input.initial_budget,
      remaining_purse: input.initial_budget,
      total_spent: 0,
      min_squad_size: input.min_squad_size,
      max_squad_size: input.max_squad_size,
      max_overseas: input.max_overseas,
      rtm_remaining: input.rtm_remaining ?? 2,
      category_limits: input.category_limits || {},
    })
    .select()
    .single();
  if (error || !data) throw new Error(error?.message || 'Failed to create team');
  return data as TeamRow;
}

// ── PLAYERS & REGISTRATIONS ──
export async function fetchCategories(tournamentId: string): Promise<PlayerCategoryRow[]> {
  if (!isSupabaseConfigured || !tournamentId) return [];
  const { data, error } = await supabase
    .from('auction_player_categories')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []) as PlayerCategoryRow[];
}

export async function fetchTournamentRegistrations(tournamentId: string): Promise<RegistrationWithPlayer[]> {
  if (!isSupabaseConfigured || !tournamentId) return [];
  const { data, error } = await supabase
    .from('auction_player_registrations')
    .select('*, player:auction_players(*)')
    .eq('tournament_id', tournamentId)
    .order('manual_order_index', { ascending: true, nullsFirst: false });
  if (error) throw new Error(error.message);
  return (data || []) as unknown as RegistrationWithPlayer[];
}

export async function createAndRegisterPlayer(input: {
  org_id: string;
  tournament_id: string;
  full_name: string;
  age?: number | null;
  nationality: string;
  batting_style: 'right' | 'left';
  bowling_style?: string;
  primary_role: 'batsman' | 'bowler' | 'all_rounder' | 'wicketkeeper';
  secondary_role?: string;
  is_wicketkeeper: boolean;
  player_origin: 'domestic' | 'overseas';
  photo_url?: string;
  category_id?: string | null;
  category_name: string;
  base_price: number;
  previous_teams?: string[];
  stats?: Record<string, unknown>;
}): Promise<RegistrationWithPlayer> {
  const fingerprint = buildDuplicateFingerprint(input.full_name, input.nationality, input.age);

  const { data: existingPlayer } = await supabase
    .from('auction_players')
    .select('*')
    .eq('org_id', input.org_id)
    .eq('duplicate_fingerprint', fingerprint)
    .maybeSingle();

  let playerId = existingPlayer?.id as string | undefined;

  if (!playerId) {
    const { data: createdPlayer, error: pErr } = await supabase
      .from('auction_players')
      .insert({
        org_id: input.org_id,
        full_name: input.full_name.trim(),
        age: input.age ?? null,
        nationality: input.nationality.trim() || 'India',
        batting_style: input.batting_style,
        bowling_style: input.bowling_style || 'medium',
        primary_role: input.primary_role,
        secondary_role: input.secondary_role || null,
        is_wicketkeeper: input.is_wicketkeeper,
        player_origin: input.player_origin,
        photo_url: input.photo_url || null,
        previous_teams: input.previous_teams || [],
        stats: input.stats || {},
        duplicate_fingerprint: fingerprint,
      })
      .select()
      .single();
    if (pErr || !createdPlayer) throw new Error(pErr?.message || 'Failed to create player');
    playerId = createdPlayer.id;
  }

  const { data: reg, error: rErr } = await supabase
    .from('auction_player_registrations')
    .upsert(
      {
        org_id: input.org_id,
        tournament_id: input.tournament_id,
        player_id: playerId,
        category_id: input.category_id || null,
        category_name: input.category_name,
        base_price: input.base_price,
        status: 'upcoming',
      },
      { onConflict: 'tournament_id,player_id' }
    )
    .select('*, player:auction_players(*)')
    .single();

  if (rErr || !reg) throw new Error(rErr?.message || 'Failed to register player');
  return reg as unknown as RegistrationWithPlayer;
}

export async function updatePlayerAndRegistration(input: {
  player_id: string;
  registration_id: string;
  full_name: string;
  age?: number | null;
  nationality: string;
  batting_style: 'right' | 'left';
  bowling_style?: string;
  primary_role: 'batsman' | 'bowler' | 'all_rounder' | 'wicketkeeper';
  is_wicketkeeper: boolean;
  player_origin: 'domestic' | 'overseas';
  category_id?: string | null;
  category_name: string;
  base_price: number;
  previous_teams?: string[];
}): Promise<void> {
  const fingerprint = buildDuplicateFingerprint(input.full_name, input.nationality, input.age);
  const { error: pErr } = await supabase
    .from('auction_players')
    .update({
      full_name: input.full_name.trim(),
      age: input.age ?? null,
      nationality: input.nationality.trim() || 'India',
      batting_style: input.batting_style,
      bowling_style: input.bowling_style || 'medium',
      primary_role: input.primary_role,
      is_wicketkeeper: input.is_wicketkeeper,
      player_origin: input.player_origin,
      previous_teams: input.previous_teams || [],
      duplicate_fingerprint: fingerprint,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.player_id);
  if (pErr) throw new Error(pErr.message);

  const { error: rErr } = await supabase
    .from('auction_player_registrations')
    .update({
      category_id: input.category_id || null,
      category_name: input.category_name,
      base_price: input.base_price,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.registration_id);
  if (rErr) throw new Error(rErr.message);
}

// ── AUCTION CONFIG & SESSIONS ──
export async function fetchAuctionConfig(tournamentId: string): Promise<AuctionConfigRow | null> {
  if (!isSupabaseConfigured || !tournamentId) return null;
  const { data, error } = await supabase
    .from('auction_configurations')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as AuctionConfigRow | null;
}

export async function saveOrCreateAuctionConfig(params: {
  configId?: string | null;
  orgId: string;
  tournamentId: string;
  payload: Partial<AuctionConfigRow>;
}): Promise<AuctionConfigRow> {
  if (params.configId) {
    const { data, error } = await supabase
      .from('auction_configurations')
      .update({ ...params.payload, updated_at: new Date().toISOString() })
      .eq('id', params.configId)
      .select()
      .single();
    if (error || !data) throw new Error(error?.message || 'Failed to save auction rules');
    return data as AuctionConfigRow;
  }

  const { data, error } = await supabase
    .from('auction_configurations')
    .insert({
      org_id: params.orgId,
      tournament_id: params.tournamentId,
      auction_name: params.payload.auction_name || 'Main Player Auction',
      ...params.payload,
    })
    .select()
    .single();
  if (error || !data) throw new Error(error?.message || 'Failed to create auction rules');
  return data as AuctionConfigRow;
}

export async function applyDefaultPurseToTeams(
  tournamentId: string,
  newInitialBudget: number
): Promise<{ updatedCount: number }> {
  const teams = await fetchTeams(tournamentId);
  let updatedCount = 0;
  for (const team of teams) {
    const spent = Number(team.total_spent || 0);
    if (newInitialBudget < spent) {
      throw new Error(
        `Cannot set purse below ${team.name}'s already spent amount (${spent}).`
      );
    }
    const { error } = await supabase
      .from('auction_teams')
      .update({
        initial_budget: newInitialBudget,
        remaining_purse: newInitialBudget - spent,
        updated_at: new Date().toISOString(),
      })
      .eq('id', team.id);
    if (error) throw new Error(error.message);
    updatedCount++;
  }
  return { updatedCount };
}

export async function fetchAuctionSessions(tournamentId: string): Promise<AuctionSessionRow[]> {
  if (!isSupabaseConfigured || !tournamentId) return [];
  const { data, error } = await supabase
    .from('auction_sessions')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as AuctionSessionRow[];
}

export async function createAuctionSessionWithQueue(input: {
  org_id: string;
  tournament_id: string;
  config: AuctionConfigRow;
  title: string;
  is_mock: boolean;
  registrations: RegistrationWithPlayer[];
  categories: PlayerCategoryRow[];
}): Promise<AuctionSessionRow> {
  const { data: userData } = await supabase.auth.getUser();
  const { data: session, error: sErr } = await supabase
    .from('auction_sessions')
    .insert({
      org_id: input.org_id,
      tournament_id: input.tournament_id,
      config_id: input.config.id,
      title: input.title.trim(),
      is_mock: input.is_mock,
      status: 'draft',
      round_number: 1,
      created_by: userData.user?.id || null,
    })
    .select()
    .single();

  if (sErr || !session) throw new Error(sErr?.message || 'Failed to create auction session');

  const catSort = new Map(input.categories.map((c) => [c.name, c.sort_order]));
  const engineRegs: AuctionPlayerRegistration[] = input.registrations.map((r) => ({
    registrationId: r.id,
    playerId: r.player_id,
    fullName: r.player.full_name,
    primaryRole: r.player.primary_role,
    isWicketkeeper: r.player.is_wicketkeeper,
    origin: r.player.player_origin,
    categoryId: r.category_id || undefined,
    categoryName: r.category_name,
    categorySortOrder: catSort.get(r.category_name) ?? 99,
    basePrice: Number(r.base_price),
    status: r.status,
    manualOrderIndex: r.manual_order_index ?? undefined,
  }));

  const ordered = buildAuctionQueue(engineRegs, input.config.order_mode);
  if (ordered.length > 0) {
    const queueRows = ordered.map((item, idx) => ({
      session_id: session.id,
      registration_id: item.registrationId,
      order_index: idx + 1,
      round_number: 1,
      state: 'queued',
    }));
    const { error: qErr } = await supabase.from('auction_player_queue').insert(queueRows);
    if (qErr) throw new Error(qErr.message);
  }

  return session as AuctionSessionRow;
}

// ── SERVER-AUTHORITATIVE LIVE AUCTION RPCs ──
export async function rpcPlaceBid(params: {
  sessionId: string;
  teamId: string;
  amount: number;
  source?: BidSource;
  idempotencyKey?: string;
}) {
  const key =
    params.idempotencyKey ||
    `bid_${params.sessionId}_${params.teamId}_${params.amount}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const { data, error } = await supabase.rpc('auction_place_bid', {
    p_session_id: params.sessionId,
    p_team_id: params.teamId,
    p_amount: params.amount,
    p_idempotency_key: key,
    p_source: params.source || 'auctioneer',
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcFinalizePlayerSale(
  sessionId: string,
  outcome: 'sold' | 'unsold' | 'withdrawn' | 'rtm',
  rtmTeamId?: string
) {
  const { data, error } = await supabase.rpc('auction_finalize_player_sale', {
    p_session_id: sessionId,
    p_outcome: outcome,
    p_rtm_team_id: rtmTeamId || null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcActivateNextPlayer(sessionId: string, registrationId?: string) {
  const { data, error } = await supabase.rpc('auction_activate_next_player', {
    p_session_id: sessionId,
    p_registration_id: registrationId || null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcToggleSessionPause(sessionId: string, pause: boolean) {
  const { data, error } = await supabase.rpc('auction_toggle_session_pause', {
    p_session_id: sessionId,
    p_pause: pause,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcUndoLastBid(sessionId: string) {
  const { data, error } = await supabase.rpc('auction_undo_last_bid', {
    p_session_id: sessionId,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcReversePlayerSale(saleId: string, reason: string, reopenPlayer = true) {
  const { data, error } = await supabase.rpc('auction_reverse_player_sale', {
    p_sale_id: saleId,
    p_reason: reason,
    p_reopen_player: reopenPlayer,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcRetainPlayer(
  tournamentId: string,
  registrationId: string,
  teamId: string,
  retainedPrice: number
) {
  const { data, error } = await supabase.rpc('auction_retain_player', {
    p_tournament_id: tournamentId,
    p_registration_id: registrationId,
    p_team_id: teamId,
    p_retained_price: retainedPrice,
  });
  if (error) throw new Error(error.message);
  return data;
}
