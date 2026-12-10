-- Migration 002: Strict Multi-Tenant Row Level Security (RLS) & Role Helpers

-- Helper functions (SECURITY DEFINER to avoid recursive RLS evaluation)
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND global_role = 'super_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin() OR EXISTS (
    SELECT 1 FROM public.organisation_memberships
    WHERE org_id = p_org_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_admin(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin() OR EXISTS (
    SELECT 1 FROM public.organisation_memberships
    WHERE org_id = p_org_id AND user_id = auth.uid() AND role = 'org_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_tournament_member(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.tournaments t
      WHERE t.id = p_tournament_id AND public.is_org_member(t.org_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.tournament_memberships tm
      WHERE tm.tournament_id = p_tournament_id AND tm.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.team_memberships teamm
      WHERE teamm.tournament_id = p_tournament_id AND teamm.user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_tournament_admin(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.tournaments t
      WHERE t.id = p_tournament_id AND public.is_org_admin(t.org_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.tournament_memberships tm
      WHERE tm.tournament_id = p_tournament_id AND tm.user_id = auth.uid() AND tm.role = 'tournament_admin'
    );
$$;

CREATE OR REPLACE FUNCTION public.is_auction_operator(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_tournament_admin(p_tournament_id)
    OR EXISTS (
      SELECT 1 FROM public.tournament_memberships tm
      WHERE tm.tournament_id = p_tournament_id AND tm.user_id = auth.uid() AND tm.role IN ('tournament_admin', 'auctioneer')
    );
$$;

CREATE OR REPLACE FUNCTION public.is_team_member(p_team_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_memberships
    WHERE team_id = p_team_id AND user_id = auth.uid()
  );
$$;

-- Enable RLS across all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organisation_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_player_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_player_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_squads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY "Users read own profile or shared org members"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_super_admin() OR EXISTS (
    SELECT 1 FROM public.organisation_memberships m1
    JOIN public.organisation_memberships m2 ON m1.org_id = m2.org_id
    WHERE m1.user_id = auth.uid() AND m2.user_id = profiles.id
  ));

CREATE POLICY "Users update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND global_role = (SELECT global_role FROM public.profiles WHERE id = auth.uid()));

-- Subscription plans: public read
CREATE POLICY "Public read active subscription plans"
  ON public.subscription_plans FOR SELECT USING (is_active = TRUE);

-- Organisations
CREATE POLICY "Org members can read organisations"
  ON public.organisations FOR SELECT TO authenticated
  USING (public.is_org_member(id) OR created_by = auth.uid());

CREATE POLICY "Authenticated users can create organisations"
  ON public.organisations FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "Org admins can update organisations"
  ON public.organisations FOR UPDATE TO authenticated
  USING (public.is_org_admin(id))
  WITH CHECK (public.is_org_admin(id));

-- Organisation memberships
CREATE POLICY "Org members view org memberships"
  ON public.organisation_memberships FOR SELECT TO authenticated
  USING (public.is_org_member(org_id) OR user_id = auth.uid());

CREATE POLICY "Org admins manage org memberships"
  ON public.organisation_memberships FOR ALL TO authenticated
  USING (public.is_org_admin(org_id) OR (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.organisations o WHERE o.id = org_id AND o.created_by = auth.uid())))
  WITH CHECK (public.is_org_admin(org_id) OR (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.organisations o WHERE o.id = org_id AND o.created_by = auth.uid())));

-- Tournaments (also readable via public live auction display when status is auction_live/completed)
CREATE POLICY "Members or public live viewers read tournaments"
  ON public.tournaments FOR SELECT
  USING (
    public.is_tournament_member(id)
    OR status IN ('auction_live', 'completed')
  );

CREATE POLICY "Org admins create tournaments"
  ON public.tournaments FOR INSERT TO authenticated
  WITH CHECK (public.is_org_admin(org_id));

CREATE POLICY "Tournament or org admins update tournaments"
  ON public.tournaments FOR UPDATE TO authenticated
  USING (public.is_tournament_admin(id))
  WITH CHECK (public.is_tournament_admin(id));

CREATE POLICY "Org admins delete tournaments"
  ON public.tournaments FOR DELETE TO authenticated
  USING (public.is_org_admin(org_id));

-- Tournament memberships
CREATE POLICY "Tournament members read tournament memberships"
  ON public.tournament_memberships FOR SELECT TO authenticated
  USING (public.is_tournament_member(tournament_id));

CREATE POLICY "Tournament admins manage tournament memberships"
  ON public.tournament_memberships FOR ALL TO authenticated
  USING (public.is_tournament_admin(tournament_id))
  WITH CHECK (public.is_tournament_admin(tournament_id));

-- Teams (public read only for active/completed tournaments for public display; writes restricted to admins)
CREATE POLICY "Members and public live viewers read teams"
  ON public.teams FOR SELECT
  USING (
    public.is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "Tournament admins manage teams"
  ON public.teams FOR ALL TO authenticated
  USING (public.is_tournament_admin(tournament_id))
  WITH CHECK (public.is_tournament_admin(tournament_id));

-- Team memberships (private to tournament admins and the team itself)
CREATE POLICY "Team members and admins read team memberships"
  ON public.team_memberships FOR SELECT TO authenticated
  USING (public.is_tournament_admin(tournament_id) OR public.is_team_member(team_id) OR user_id = auth.uid());

CREATE POLICY "Tournament admins or team owners manage team memberships"
  ON public.team_memberships FOR ALL TO authenticated
  USING (public.is_tournament_admin(tournament_id))
  WITH CHECK (public.is_tournament_admin(tournament_id));

-- Players
CREATE POLICY "Org members and public live viewers read players"
  ON public.players FOR SELECT
  USING (
    public.is_org_member(org_id)
    OR EXISTS (
      SELECT 1 FROM public.tournament_player_registrations r
      JOIN public.tournaments t ON t.id = r.tournament_id
      WHERE r.player_id = players.id AND t.status IN ('auction_live', 'completed')
    )
  );

CREATE POLICY "Org members manage players"
  ON public.players FOR ALL TO authenticated
  USING (public.is_org_member(org_id))
  WITH CHECK (public.is_org_member(org_id));

-- Categories & Registrations
CREATE POLICY "Read categories for members or public live"
  ON public.player_categories FOR SELECT
  USING (
    public.is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "Tournament admins manage categories"
  ON public.player_categories FOR ALL TO authenticated
  USING (public.is_tournament_admin(tournament_id))
  WITH CHECK (public.is_tournament_admin(tournament_id));

CREATE POLICY "Read registrations for members or public live"
  ON public.tournament_player_registrations FOR SELECT
  USING (
    public.is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "Tournament admins manage registrations"
  ON public.tournament_player_registrations FOR ALL TO authenticated
  USING (public.is_tournament_admin(tournament_id))
  WITH CHECK (public.is_tournament_admin(tournament_id));

-- Auction Configs & Rules
CREATE POLICY "Read auction configs for members or public live"
  ON public.auction_configs FOR SELECT
  USING (
    public.is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "Tournament admins manage auction configs"
  ON public.auction_configs FOR ALL TO authenticated
  USING (public.is_tournament_admin(tournament_id))
  WITH CHECK (public.is_tournament_admin(tournament_id));

CREATE POLICY "Read auction rules for members"
  ON public.auction_rules FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.auction_configs c WHERE c.id = config_id AND public.is_tournament_member(c.tournament_id)));

CREATE POLICY "Tournament admins manage auction rules"
  ON public.auction_rules FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.auction_configs c WHERE c.id = config_id AND public.is_tournament_admin(c.tournament_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.auction_configs c WHERE c.id = config_id AND public.is_tournament_admin(c.tournament_id)));

-- Auction Sessions & Queue
CREATE POLICY "Read auction sessions for members or live public"
  ON public.auction_sessions FOR SELECT
  USING (
    public.is_tournament_member(tournament_id)
    OR status IN ('live', 'paused', 'completed')
  );

CREATE POLICY "Auction operators manage auction sessions"
  ON public.auction_sessions FOR ALL TO authenticated
  USING (public.is_auction_operator(tournament_id))
  WITH CHECK (public.is_auction_operator(tournament_id));

CREATE POLICY "Read queue for members or live public"
  ON public.auction_player_queue FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.auction_sessions s
    WHERE s.id = session_id AND (public.is_tournament_member(s.tournament_id) OR s.status IN ('live', 'paused', 'completed'))
  ));

CREATE POLICY "Auction operators manage queue"
  ON public.auction_player_queue FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.auction_sessions s WHERE s.id = session_id AND public.is_auction_operator(s.tournament_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.auction_sessions s WHERE s.id = session_id AND public.is_auction_operator(s.tournament_id)));

-- Bids, Sales, Squads, Events: Reads allowed for members / live public display; DIRECT CLIENT WRITES BLOCKED (must go through atomic RPCs!)
CREATE POLICY "Read bids for members or live public"
  ON public.bids FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.auction_sessions s
    WHERE s.id = session_id AND (public.is_tournament_member(s.tournament_id) OR s.status IN ('live', 'paused', 'completed'))
  ));

CREATE POLICY "Read player sales for members or live public"
  ON public.player_sales FOR SELECT
  USING (
    public.is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.auction_sessions s WHERE s.id = session_id AND s.status IN ('live', 'paused', 'completed'))
  );

CREATE POLICY "Read team squads for members or live public"
  ON public.team_squads FOR SELECT
  USING (
    public.is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "Read auction events for members or live public"
  ON public.auction_events FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.auction_sessions s
    WHERE s.id = session_id AND (public.is_tournament_member(s.tournament_id) OR s.status IN ('live', 'paused', 'completed'))
  ));

-- Financial Transactions & Audit Logs: NEVER exposed to public viewers; restricted to org/tournament admins or own team
CREATE POLICY "Admins and team owners read financial transactions"
  ON public.financial_transactions FOR SELECT TO authenticated
  USING (public.is_tournament_admin(tournament_id) OR public.is_team_member(team_id));

CREATE POLICY "Admins read audit logs"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    (org_id IS NOT NULL AND public.is_org_admin(org_id))
    OR (tournament_id IS NOT NULL AND public.is_tournament_admin(tournament_id))
    OR public.is_super_admin()
  );

-- Notifications
CREATE POLICY "Users read and update own notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users mark own notifications read"
  ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
