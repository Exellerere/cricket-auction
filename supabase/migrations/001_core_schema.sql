-- Migration 001: Commercial Cricket Auction Management Platform - Core Relational Schema
-- Independent Supabase Database (Separate from CricketLive)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Profiles (extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT NOT NULL DEFAULT 'Cricket User',
  avatar_url TEXT,
  phone TEXT,
  global_role TEXT NOT NULL DEFAULT 'user' CHECK (global_role IN ('super_admin', 'user')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Commercial SaaS Subscription Plans
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_monthly_cents INTEGER NOT NULL DEFAULT 0,
  max_tournaments INTEGER NOT NULL DEFAULT 3,
  max_teams_per_tournament INTEGER NOT NULL DEFAULT 12,
  max_concurrent_sessions INTEGER NOT NULL DEFAULT 1,
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.subscription_plans (id, name, price_monthly_cents, max_tournaments, max_teams_per_tournament, max_concurrent_sessions, features)
VALUES
  ('free', 'Community / Academy Free', 0, 3, 12, 1, '{"bulk_import": true, "public_display": true, "exports": ["csv"]}'::jsonb),
  ('pro_league', 'Pro League', 4900, 25, 32, 5, '{"bulk_import": true, "public_display": true, "rtm": true, "exports": ["csv", "xlsx", "pdf"], "custom_branding": true}'::jsonb),
  ('enterprise', 'State Association & Franchise', 19900, 999, 100, 25, '{"bulk_import": true, "public_display": true, "rtm": true, "exports": ["csv", "xlsx", "pdf"], "custom_branding": true, "api_access": true}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 3. Organisations (Multi-tenant isolation root)
CREATE TABLE IF NOT EXISTS public.organisations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  logo_url TEXT,
  primary_color TEXT DEFAULT '#0284c7',
  accent_color TEXT DEFAULT '#FEF08A',
  plan_id TEXT NOT NULL DEFAULT 'free' REFERENCES public.subscription_plans(id),
  billing_email TEXT,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  external_ref TEXT, -- Future CricketLive integration mapping key
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Organisation Memberships
CREATE TABLE IF NOT EXISTS public.organisation_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('org_admin', 'staff')),
  invited_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, user_id)
);

-- 5. Tournaments
CREATE TABLE IF NOT EXISTS public.tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  logo_url TEXT,
  venue TEXT,
  city TEXT,
  start_date DATE,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'registration_open', 'auction_live', 'completed', 'archived')),
  branding JSONB NOT NULL DEFAULT '{}'::jsonb,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  external_ref TEXT, -- Future CricketLive integration mapping key
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, slug)
);

-- 6. Tournament Memberships
CREATE TABLE IF NOT EXISTS public.tournament_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('tournament_admin', 'auctioneer', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, user_id)
);

-- 7. Teams / Franchises
CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  short_code TEXT NOT NULL,
  logo_url TEXT,
  primary_color TEXT DEFAULT '#0284c7',
  initial_budget NUMERIC(16, 2) NOT NULL CHECK (initial_budget >= 0),
  remaining_purse NUMERIC(16, 2) NOT NULL CHECK (remaining_purse >= 0),
  total_spent NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  min_squad_size INTEGER NOT NULL DEFAULT 15 CHECK (min_squad_size >= 1),
  max_squad_size INTEGER NOT NULL DEFAULT 22 CHECK (max_squad_size >= min_squad_size),
  max_overseas INTEGER NOT NULL DEFAULT 8 CHECK (max_overseas >= 0),
  rtm_remaining INTEGER NOT NULL DEFAULT 2 CHECK (rtm_remaining >= 0),
  category_limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  external_ref TEXT, -- Future CricketLive team mapping key
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, name),
  UNIQUE (tournament_id, short_code)
);

-- 8. Team Memberships (Owners & Bidding Representatives)
CREATE TABLE IF NOT EXISTS public.team_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('team_owner', 'team_rep')),
  can_bid BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (team_id, user_id)
);

-- 9. Players (Organisation-scoped Player Pool)
CREATE TABLE IF NOT EXISTS public.players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  photo_url TEXT,
  age INTEGER CHECK (age IS NULL OR (age >= 10 AND age <= 75)),
  nationality TEXT NOT NULL DEFAULT 'India',
  batting_style TEXT NOT NULL DEFAULT 'right' CHECK (batting_style IN ('right', 'left')),
  bowling_style TEXT DEFAULT 'medium',
  primary_role TEXT NOT NULL DEFAULT 'batsman' CHECK (primary_role IN ('batsman', 'bowler', 'all_rounder', 'wicketkeeper')),
  secondary_role TEXT,
  is_wicketkeeper BOOLEAN NOT NULL DEFAULT FALSE,
  player_origin TEXT NOT NULL DEFAULT 'domestic' CHECK (player_origin IN ('domestic', 'overseas')),
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  previous_teams TEXT[] NOT NULL DEFAULT '{}',
  duplicate_fingerprint TEXT,
  external_ref TEXT, -- Future CricketLive player mapping key
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Custom Player Categories per Tournament
CREATE TABLE IF NOT EXISTS public.player_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 1,
  default_base_price NUMERIC(16, 2) NOT NULL DEFAULT 2000000 CHECK (default_base_price >= 0),
  min_required_per_team INTEGER NOT NULL DEFAULT 0,
  max_allowed_per_team INTEGER,
  badge_color TEXT NOT NULL DEFAULT '#FEF08A',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, name)
);

-- 11. Tournament Player Registrations
CREATE TABLE IF NOT EXISTS public.tournament_player_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.player_categories(id) ON DELETE SET NULL,
  category_name TEXT NOT NULL DEFAULT 'Standard',
  base_price NUMERIC(16, 2) NOT NULL CHECK (base_price >= 0),
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'in_auction', 'sold', 'unsold', 'withdrawn', 'retained', 'reopened')),
  manual_order_index INTEGER,
  retained_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  retained_price NUMERIC(16, 2),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, player_id)
);

-- 12. Auction Configurations
CREATE TABLE IF NOT EXISTS public.auction_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  auction_name TEXT NOT NULL DEFAULT 'Main Player Auction',
  format TEXT NOT NULL DEFAULT 'traditional' CHECK (format IN ('traditional', 'auctioneer_led', 'team_rep_live', 'mock')),
  currency_code TEXT NOT NULL DEFAULT 'INR',
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  currency_notation TEXT NOT NULL DEFAULT 'indian_cr_lakh',
  default_base_price NUMERIC(16, 2) NOT NULL DEFAULT 2000000,
  min_bid_increment NUMERIC(16, 2) NOT NULL DEFAULT 500000,
  increment_tiers JSONB NOT NULL DEFAULT '[{"upToAmount":10000000,"increment":500000},{"upToAmount":50000000,"increment":1000000},{"upToAmount":null,"increment":2500000}]'::jsonb,
  max_bid_cap NUMERIC(16, 2),
  timer_seconds INTEGER NOT NULL DEFAULT 20 CHECK (timer_seconds >= 5 AND timer_seconds <= 300),
  reset_on_bid_seconds INTEGER NOT NULL DEFAULT 15 CHECK (reset_on_bid_seconds >= 3 AND reset_on_bid_seconds <= 120),
  warning_threshold_seconds INTEGER NOT NULL DEFAULT 5,
  allow_team_rep_bidding BOOLEAN NOT NULL DEFAULT TRUE,
  allow_rtm BOOLEAN NOT NULL DEFAULT TRUE,
  max_rtm_per_team INTEGER NOT NULL DEFAULT 2,
  allow_retentions BOOLEAN NOT NULL DEFAULT TRUE,
  unsold_round_policy TEXT NOT NULL DEFAULT 'single_reauction' CHECK (unsold_round_policy IN ('single_reauction', 'unlimited_reauction', 'no_reauction')),
  order_mode TEXT NOT NULL DEFAULT 'category_wise' CHECK (order_mode IN ('category_wise', 'randomised', 'base_price_desc', 'manual')),
  enforce_min_squad_reserve BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, auction_name)
);

-- 13. Custom Auction Rules (Extensible rules engine table)
CREATE TABLE IF NOT EXISTS public.auction_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id UUID NOT NULL REFERENCES public.auction_configs(id) ON DELETE CASCADE,
  rule_key TEXT NOT NULL,
  rule_type TEXT NOT NULL,
  rule_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (config_id, rule_key)
);

-- 14. Auction Sessions (Live State Machine Root)
CREATE TABLE IF NOT EXISTS public.auction_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  config_id UUID NOT NULL REFERENCES public.auction_configs(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  is_mock BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live', 'paused', 'completed')),
  round_number INTEGER NOT NULL DEFAULT 1,
  current_queue_item_id UUID,
  current_registration_id UUID REFERENCES public.tournament_player_registrations(id) ON DELETE SET NULL,
  current_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  current_bid_amount NUMERIC(16, 2) NOT NULL DEFAULT 0,
  current_highest_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  previous_bid_amount NUMERIC(16, 2),
  previous_highest_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  bid_count INTEGER NOT NULL DEFAULT 0,
  timer_expires_at TIMESTAMPTZ,
  timer_paused_remaining_ms INTEGER,
  version BIGINT NOT NULL DEFAULT 1,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Auction Player Queue
CREATE TABLE IF NOT EXISTS public.auction_player_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL REFERENCES public.tournament_player_registrations(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL,
  round_number INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'active', 'completed', 'skipped')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, registration_id, round_number)
);

-- 16. Bids Ledger
CREATE TABLE IF NOT EXISTS public.bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  queue_item_id UUID REFERENCES public.auction_player_queue(id) ON DELETE SET NULL,
  registration_id UUID NOT NULL REFERENCES public.tournament_player_registrations(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  placed_by_user_id UUID REFERENCES auth.users(id),
  amount NUMERIC(16, 2) NOT NULL CHECK (amount >= 0),
  bid_source TEXT NOT NULL DEFAULT 'auctioneer' CHECK (bid_source IN ('auctioneer', 'team_rep', 'admin', 'rtm')),
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'reverted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, idempotency_key)
);

-- 17. Player Sales (Atomic Settlement Record)
CREATE TABLE IF NOT EXISTS public.player_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL REFERENCES public.tournament_player_registrations(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  sold_price NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (sold_price >= 0),
  sale_type TEXT NOT NULL CHECK (sale_type IN ('auction', 'unsold', 'withdrawn', 'retained', 'pre_auction', 'rtm')),
  is_reversed BOOLEAN NOT NULL DEFAULT FALSE,
  reversed_at TIMESTAMPTZ,
  reversed_by UUID REFERENCES auth.users(id),
  reversed_reason TEXT,
  sold_by UUID REFERENCES auth.users(id),
  sold_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate active sales for the same player in the same tournament
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_player_sale_per_tournament
  ON public.player_sales (tournament_id, player_id)
  WHERE is_reversed = FALSE AND sale_type IN ('auction', 'retained', 'pre_auction', 'rtm');

-- 18. Team Squads (Materialized Current Rosters)
CREATE TABLE IF NOT EXISTS public.team_squads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  registration_id UUID REFERENCES public.tournament_player_registrations(id) ON DELETE SET NULL,
  player_sale_id UUID REFERENCES public.player_sales(id) ON DELETE SET NULL,
  acquired_price NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (acquired_price >= 0),
  acquisition_type TEXT NOT NULL DEFAULT 'auction' CHECK (acquisition_type IN ('auction', 'retained', 'pre_auction', 'rtm')),
  category_name TEXT NOT NULL DEFAULT 'Standard',
  is_overseas BOOLEAN NOT NULL DEFAULT FALSE,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, player_id)
);

-- 19. Financial Transactions (Immutable Purse Ledger)
CREATE TABLE IF NOT EXISTS public.financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.auction_sessions(id) ON DELETE SET NULL,
  player_sale_id UUID REFERENCES public.player_sales(id) ON DELETE SET NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('initial_grant', 'player_purchase', 'reversal_refund', 'adjustment')),
  amount NUMERIC(16, 2) NOT NULL, -- negative for debits, positive for credits
  balance_after NUMERIC(16, 2) NOT NULL,
  note TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. Auction Events (Real-time Activity Stream)
CREATE TABLE IF NOT EXISTS public.auction_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. Audit Logs (Protected Compliance & Action History)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organisations(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES public.tournaments(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.auction_sessions(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES auth.users(id),
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  before_state JSONB,
  after_state JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organisations(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES public.tournaments(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'bid_alert', 'sold', 'unsold', 'warning', 'system')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for low-latency live queries
CREATE INDEX IF NOT EXISTS idx_org_members_user ON public.organisation_memberships (user_id, org_id);
CREATE INDEX IF NOT EXISTS idx_trn_members_user ON public.tournament_memberships (user_id, tournament_id);
CREATE INDEX IF NOT EXISTS idx_team_members_user ON public.team_memberships (user_id, team_id);
CREATE INDEX IF NOT EXISTS idx_players_org_fingerprint ON public.players (org_id, duplicate_fingerprint);
CREATE INDEX IF NOT EXISTS idx_reg_trn_status ON public.tournament_player_registrations (tournament_id, status);
CREATE INDEX IF NOT EXISTS idx_queue_session_order ON public.auction_player_queue (session_id, round_number, order_index);
CREATE INDEX IF NOT EXISTS idx_bids_session_created ON public.bids (session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_trn ON public.player_sales (tournament_id, is_reversed);
CREATE INDEX IF NOT EXISTS idx_squads_team ON public.team_squads (team_id);
CREATE INDEX IF NOT EXISTS idx_events_session ON public.auction_events (session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_org ON public.audit_logs (org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications (user_id, is_read, created_at DESC);

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_auction_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(
      NEW.raw_user_meta_data->>'full_name',
      NEW.raw_user_meta_data->>'name',
      SPLIT_PART(NEW.email, '@', 1),
      'Cricket User'
    ),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
    updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_auction ON auth.users;
CREATE TRIGGER on_auth_user_created_auction
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auction_user();
