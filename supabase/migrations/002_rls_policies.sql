-- Migration 002: Isolated Auction RLS Policies & Role Helpers

CREATE OR REPLACE FUNCTION public.auction_is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.auction_profiles
    WHERE id = auth.uid() AND global_role = 'super_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.auction_is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.auction_is_super_admin() OR EXISTS (
    SELECT 1 FROM public.auction_organisation_members
    WHERE org_id = p_org_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.auction_is_org_admin(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.auction_is_super_admin() OR EXISTS (
    SELECT 1 FROM public.auction_organisation_members
    WHERE org_id = p_org_id AND user_id = auth.uid() AND role = 'org_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.auction_is_tournament_member(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.auction_is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.auction_tournaments t
      WHERE t.id = p_tournament_id AND public.auction_is_org_member(t.org_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.auction_tournament_members tm
      WHERE tm.tournament_id = p_tournament_id AND tm.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.auction_team_members teamm
      WHERE teamm.tournament_id = p_tournament_id AND teamm.user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.auction_is_tournament_admin(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.auction_is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.auction_tournaments t
      WHERE t.id = p_tournament_id AND public.auction_is_org_admin(t.org_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.auction_tournament_members tm
      WHERE tm.tournament_id = p_tournament_id AND tm.user_id = auth.uid() AND tm.role = 'tournament_admin'
    );
$$;

CREATE OR REPLACE FUNCTION public.auction_is_operator(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.auction_is_tournament_admin(p_tournament_id)
    OR EXISTS (
      SELECT 1 FROM public.auction_tournament_members tm
      WHERE tm.tournament_id = p_tournament_id AND tm.user_id = auth.uid() AND tm.role IN ('tournament_admin', 'auctioneer')
    );
$$;

CREATE OR REPLACE FUNCTION public.auction_is_team_member(p_team_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.auction_team_members
    WHERE team_id = p_team_id AND user_id = auth.uid()
  );
$$;

-- Enable RLS on all auction_* tables
ALTER TABLE public.auction_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_organisation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_tournament_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_player_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_player_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_player_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_squads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_notifications ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY "auction_profiles_select"
  ON public.auction_profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.auction_is_super_admin() OR EXISTS (
    SELECT 1 FROM public.auction_organisation_members m1
    JOIN public.auction_organisation_members m2 ON m1.org_id = m2.org_id
    WHERE m1.user_id = auth.uid() AND m2.user_id = auction_profiles.id
  ));

CREATE POLICY "auction_profiles_insert_self"
  ON public.auction_profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND global_role = 'user');

CREATE POLICY "auction_profiles_update_self"
  ON public.auction_profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND global_role = (SELECT global_role FROM public.auction_profiles WHERE id = auth.uid()));

-- Plans
CREATE POLICY "auction_plans_public_read"
  ON public.auction_subscription_plans FOR SELECT USING (is_active = TRUE);

-- Organisations
CREATE POLICY "auction_orgs_select"
  ON public.auction_organisations FOR SELECT TO authenticated
  USING (public.auction_is_org_member(id) OR created_by = auth.uid());

CREATE POLICY "auction_orgs_insert"
  ON public.auction_organisations FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "auction_orgs_update"
  ON public.auction_organisations FOR UPDATE TO authenticated
  USING (public.auction_is_org_admin(id))
  WITH CHECK (public.auction_is_org_admin(id));

-- Organisation Members
CREATE POLICY "auction_org_members_select"
  ON public.auction_organisation_members FOR SELECT TO authenticated
  USING (public.auction_is_org_member(org_id) OR user_id = auth.uid());

CREATE POLICY "auction_org_members_write"
  ON public.auction_organisation_members FOR ALL TO authenticated
  USING (public.auction_is_org_admin(org_id) OR (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.auction_organisations o WHERE o.id = org_id AND o.created_by = auth.uid())))
  WITH CHECK (public.auction_is_org_admin(org_id) OR (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.auction_organisations o WHERE o.id = org_id AND o.created_by = auth.uid())));

-- Tournaments
CREATE POLICY "auction_tournaments_select"
  ON public.auction_tournaments FOR SELECT
  USING (public.auction_is_tournament_member(id) OR status IN ('auction_live', 'completed'));

CREATE POLICY "auction_tournaments_insert"
  ON public.auction_tournaments FOR INSERT TO authenticated
  WITH CHECK (public.auction_is_org_admin(org_id));

CREATE POLICY "auction_tournaments_update"
  ON public.auction_tournaments FOR UPDATE TO authenticated
  USING (public.auction_is_tournament_admin(id))
  WITH CHECK (public.auction_is_tournament_admin(id));

CREATE POLICY "auction_tournaments_delete"
  ON public.auction_tournaments FOR DELETE TO authenticated
  USING (public.auction_is_org_admin(org_id));

-- Tournament Members
CREATE POLICY "auction_trn_members_select"
  ON public.auction_tournament_members FOR SELECT TO authenticated
  USING (public.auction_is_tournament_member(tournament_id));

CREATE POLICY "auction_trn_members_write"
  ON public.auction_tournament_members FOR ALL TO authenticated
  USING (public.auction_is_tournament_admin(tournament_id))
  WITH CHECK (public.auction_is_tournament_admin(tournament_id));

-- Teams
CREATE POLICY "auction_teams_select"
  ON public.auction_teams FOR SELECT
  USING (
    public.auction_is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.auction_tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "auction_teams_write"
  ON public.auction_teams FOR ALL TO authenticated
  USING (public.auction_is_tournament_admin(tournament_id))
  WITH CHECK (public.auction_is_tournament_admin(tournament_id));

-- Team Members
CREATE POLICY "auction_team_members_select"
  ON public.auction_team_members FOR SELECT TO authenticated
  USING (public.auction_is_tournament_admin(tournament_id) OR public.auction_is_team_member(team_id) OR user_id = auth.uid());

CREATE POLICY "auction_team_members_write"
  ON public.auction_team_members FOR ALL TO authenticated
  USING (public.auction_is_tournament_admin(tournament_id))
  WITH CHECK (public.auction_is_tournament_admin(tournament_id));

-- Players
CREATE POLICY "auction_players_select"
  ON public.auction_players FOR SELECT
  USING (
    public.auction_is_org_member(org_id)
    OR EXISTS (
      SELECT 1 FROM public.auction_player_registrations r
      JOIN public.auction_tournaments t ON t.id = r.tournament_id
      WHERE r.player_id = auction_players.id AND t.status IN ('auction_live', 'completed')
    )
  );

CREATE POLICY "auction_players_write"
  ON public.auction_players FOR ALL TO authenticated
  USING (public.auction_is_org_member(org_id))
  WITH CHECK (public.auction_is_org_member(org_id));

-- Categories & Registrations
CREATE POLICY "auction_categories_select"
  ON public.auction_player_categories FOR SELECT
  USING (
    public.auction_is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.auction_tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "auction_categories_write"
  ON public.auction_player_categories FOR ALL TO authenticated
  USING (public.auction_is_tournament_admin(tournament_id))
  WITH CHECK (public.auction_is_tournament_admin(tournament_id));

CREATE POLICY "auction_registrations_select"
  ON public.auction_player_registrations FOR SELECT
  USING (
    public.auction_is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.auction_tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "auction_registrations_write"
  ON public.auction_player_registrations FOR ALL TO authenticated
  USING (public.auction_is_tournament_admin(tournament_id))
  WITH CHECK (public.auction_is_tournament_admin(tournament_id));

-- Configurations & Rules
CREATE POLICY "auction_configs_select"
  ON public.auction_configurations FOR SELECT
  USING (
    public.auction_is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.auction_tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "auction_configs_write"
  ON public.auction_configurations FOR ALL TO authenticated
  USING (public.auction_is_tournament_admin(tournament_id))
  WITH CHECK (public.auction_is_tournament_admin(tournament_id));

CREATE POLICY "auction_rules_select"
  ON public.auction_rules FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.auction_configurations c WHERE c.id = config_id AND public.auction_is_tournament_member(c.tournament_id)));

CREATE POLICY "auction_rules_write"
  ON public.auction_rules FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.auction_configurations c WHERE c.id = config_id AND public.auction_is_tournament_admin(c.tournament_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.auction_configurations c WHERE c.id = config_id AND public.auction_is_tournament_admin(c.tournament_id)));

-- Sessions & Queue
CREATE POLICY "auction_sessions_select"
  ON public.auction_sessions FOR SELECT
  USING (public.auction_is_tournament_member(tournament_id) OR status IN ('live', 'paused', 'completed'));

CREATE POLICY "auction_sessions_write"
  ON public.auction_sessions FOR ALL TO authenticated
  USING (public.auction_is_operator(tournament_id))
  WITH CHECK (public.auction_is_operator(tournament_id));

CREATE POLICY "auction_queue_select"
  ON public.auction_player_queue FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.auction_sessions s
    WHERE s.id = session_id AND (public.auction_is_tournament_member(s.tournament_id) OR s.status IN ('live', 'paused', 'completed'))
  ));

CREATE POLICY "auction_queue_write"
  ON public.auction_player_queue FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.auction_sessions s WHERE s.id = session_id AND public.auction_is_operator(s.tournament_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.auction_sessions s WHERE s.id = session_id AND public.auction_is_operator(s.tournament_id)));

-- Bids, Sales, Squads, Events (direct client writes blocked; atomic RPCs only)
CREATE POLICY "auction_bids_select"
  ON public.auction_bids FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.auction_sessions s
    WHERE s.id = session_id AND (public.auction_is_tournament_member(s.tournament_id) OR s.status IN ('live', 'paused', 'completed'))
  ));

CREATE POLICY "auction_sales_select"
  ON public.auction_sales FOR SELECT
  USING (
    public.auction_is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.auction_sessions s WHERE s.id = session_id AND s.status IN ('live', 'paused', 'completed'))
  );

CREATE POLICY "auction_squads_select"
  ON public.auction_squads FOR SELECT
  USING (
    public.auction_is_tournament_member(tournament_id)
    OR EXISTS (SELECT 1 FROM public.auction_tournaments t WHERE t.id = tournament_id AND t.status IN ('auction_live', 'completed'))
  );

CREATE POLICY "auction_events_select"
  ON public.auction_events FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.auction_sessions s
    WHERE s.id = session_id AND (public.auction_is_tournament_member(s.tournament_id) OR s.status IN ('live', 'paused', 'completed'))
  ));

-- Transactions & Audit Logs (never public)
CREATE POLICY "auction_transactions_select"
  ON public.auction_transactions FOR SELECT TO authenticated
  USING (public.auction_is_tournament_admin(tournament_id) OR public.auction_is_team_member(team_id));

CREATE POLICY "auction_audit_logs_select"
  ON public.auction_audit_logs FOR SELECT TO authenticated
  USING (
    (org_id IS NOT NULL AND public.auction_is_org_admin(org_id))
    OR (tournament_id IS NOT NULL AND public.auction_is_tournament_admin(tournament_id))
    OR public.auction_is_super_admin()
  );

-- Notifications
CREATE POLICY "auction_notifications_select"
  ON public.auction_notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "auction_notifications_update"
  ON public.auction_notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
