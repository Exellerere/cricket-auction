-- Migration 006: Add default_team_purse, increment_mode, and allow 0 base price winning bids

ALTER TABLE public.auction_configurations
  ADD COLUMN IF NOT EXISTS default_team_purse NUMERIC(16, 2) NOT NULL DEFAULT 100000000 CHECK (default_team_purse >= 0),
  ADD COLUMN IF NOT EXISTS increment_mode TEXT NOT NULL DEFAULT 'tiered' CHECK (increment_mode IN ('flat', 'tiered'));

-- Update auction_place_bid to honour increment_mode ('flat' vs 'tiered')
CREATE OR REPLACE FUNCTION public.auction_place_bid(
  p_session_id UUID,
  p_team_id UUID,
  p_amount NUMERIC,
  p_idempotency_key TEXT,
  p_source TEXT DEFAULT 'auctioneer'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session public.auction_sessions%ROWTYPE;
  v_config public.auction_configurations%ROWTYPE;
  v_team public.auction_teams%ROWTYPE;
  v_reg public.auction_player_registrations%ROWTYPE;
  v_player public.auction_players%ROWTYPE;
  v_existing_bid public.auction_bids%ROWTYPE;
  v_is_operator BOOLEAN;
  v_is_team_bidder BOOLEAN;
  v_squad_count INTEGER;
  v_overseas_count INTEGER;
  v_category_count INTEGER;
  v_category_max INTEGER;
  v_min_pool_base NUMERIC;
  v_slots_after_this INTEGER;
  v_max_safe_bid NUMERIC;
  v_req_increment NUMERIC;
  v_req_min_bid NUMERIC;
  v_new_bid_id UUID;
  v_new_expires_at TIMESTAMPTZ;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_existing_bid
  FROM public.auction_bids
  WHERE session_id = p_session_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'idempotent', true, 'bid_id', v_existing_bid.id, 'amount', v_existing_bid.amount);
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction session not found'; END IF;
  IF v_session.status <> 'live' THEN
    RAISE EXCEPTION 'Auction session is not live (current status: %)', v_session.status;
  END IF;
  IF v_session.current_registration_id IS NULL OR v_session.current_player_id IS NULL THEN
    RAISE EXCEPTION 'No active player on the auction block';
  END IF;

  SELECT * INTO v_config FROM public.auction_configurations WHERE id = v_session.config_id;
  SELECT * INTO v_team FROM public.auction_teams WHERE id = p_team_id AND tournament_id = v_session.tournament_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found in this tournament'; END IF;

  v_is_operator := public.auction_is_operator(v_session.tournament_id);
  v_is_team_bidder := EXISTS (
    SELECT 1 FROM public.auction_team_members
    WHERE team_id = p_team_id AND user_id = v_user_id AND can_bid = TRUE
  );

  IF p_source IN ('auctioneer', 'admin') THEN
    IF NOT v_is_operator THEN
      RAISE EXCEPTION 'Only authorised auctioneers or admins can place % bids', p_source;
    END IF;
  ELSIF p_source = 'team_rep' THEN
    IF NOT (v_is_team_bidder OR v_is_operator) THEN
      RAISE EXCEPTION 'You are not authorised to bid for this team';
    END IF;
    IF NOT v_config.allow_team_rep_bidding AND NOT v_is_operator THEN
      RAISE EXCEPTION 'Direct team representative bidding is disabled';
    END IF;
  ELSIF p_source = 'rtm' THEN
    IF NOT v_is_operator THEN
      RAISE EXCEPTION 'Only auctioneer/admin may record RTM match';
    END IF;
    IF NOT v_config.allow_rtm OR v_team.rtm_remaining <= 0 THEN
      RAISE EXCEPTION 'Team has no RTM cards remaining';
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid bid source: %', p_source;
  END IF;

  IF p_source = 'team_rep' AND v_session.timer_expires_at IS NOT NULL AND NOW() > v_session.timer_expires_at THEN
    RAISE EXCEPTION 'Bidding timer has expired for this player';
  END IF;

  SELECT * INTO v_reg FROM public.auction_player_registrations WHERE id = v_session.current_registration_id FOR UPDATE;
  SELECT * INTO v_player FROM public.auction_players WHERE id = v_session.current_player_id;

  IF v_reg.status NOT IN ('in_auction', 'reopened') THEN
    RAISE EXCEPTION 'Active player is no longer eligible for bidding (status: %)', v_reg.status;
  END IF;

  IF v_session.bid_count > 0 AND v_session.current_highest_team_id = p_team_id AND p_source <> 'rtm' THEN
    RAISE EXCEPTION '% already holds the highest bid', v_team.name;
  END IF;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE is_overseas), COUNT(*) FILTER (WHERE category_name = v_reg.category_name)
  INTO v_squad_count, v_overseas_count, v_category_count
  FROM public.auction_squads
  WHERE team_id = p_team_id;

  IF v_squad_count >= v_team.max_squad_size THEN
    RAISE EXCEPTION '% has reached maximum squad size (%)', v_team.name, v_team.max_squad_size;
  END IF;

  IF v_player.player_origin = 'overseas' AND v_overseas_count >= v_team.max_overseas THEN
    RAISE EXCEPTION '% has reached maximum overseas players (%)', v_team.name, v_team.max_overseas;
  END IF;

  v_category_max := NULLIF((v_team.category_limits->v_reg.category_name)->>'max', '')::INTEGER;
  IF v_category_max IS NOT NULL AND v_category_count >= v_category_max THEN
    RAISE EXCEPTION '% has reached limit (%) for category %', v_team.name, v_category_max, v_reg.category_name;
  END IF;

  IF v_session.bid_count = 0 OR v_session.current_bid_amount <= 0 THEN
    v_req_increment := 0;
    v_req_min_bid := GREATEST(0, v_reg.base_price);
  ELSE
    IF COALESCE(v_config.increment_mode, 'tiered') = 'flat' THEN
      v_req_increment := GREATEST(1, COALESCE(v_config.min_bid_increment, 1));
    ELSE
      v_req_increment := public.auction_compute_required_increment(v_session.current_bid_amount, v_config.increment_tiers, v_config.min_bid_increment);
    END IF;
    v_req_min_bid := v_session.current_bid_amount + v_req_increment;
  END IF;

  IF p_source = 'rtm' THEN
    IF p_amount < v_session.current_bid_amount THEN
      RAISE EXCEPTION 'RTM bid must match current bid (%)', v_session.current_bid_amount;
    END IF;
  ELSIF p_amount < v_req_min_bid THEN
    RAISE EXCEPTION 'Bid (%) is below minimum required bid (%)', p_amount, v_req_min_bid;
  END IF;

  IF v_config.max_bid_cap IS NOT NULL AND v_config.max_bid_cap > 0 AND p_amount > v_config.max_bid_cap THEN
    RAISE EXCEPTION 'Bid exceeds tournament max bid cap (%)', v_config.max_bid_cap;
  END IF;

  IF p_amount > v_team.remaining_purse THEN
    RAISE EXCEPTION 'Insufficient purse: % remaining', v_team.remaining_purse;
  END IF;

  IF v_config.enforce_min_squad_reserve THEN
    SELECT COALESCE(MIN(base_price), v_config.default_base_price)
    INTO v_min_pool_base
    FROM public.auction_player_registrations
    WHERE tournament_id = v_session.tournament_id AND status IN ('upcoming', 'reopened', 'in_auction');

    v_slots_after_this := GREATEST(0, v_team.min_squad_size - (v_squad_count + 1));
    v_max_safe_bid := GREATEST(0, v_team.remaining_purse - (v_slots_after_this * COALESCE(v_min_pool_base, 0)));
    IF p_amount > v_max_safe_bid THEN
      RAISE EXCEPTION 'Bid exceeds Max Safe Bid (%) required to retain minimum squad reserve', v_max_safe_bid;
    END IF;
  END IF;

  INSERT INTO public.auction_bids (
    org_id, session_id, queue_item_id, registration_id, player_id, team_id,
    placed_by_user_id, amount, bid_source, idempotency_key, status
  )
  VALUES (
    v_session.org_id, p_session_id, v_session.current_queue_item_id, v_session.current_registration_id,
    v_session.current_player_id, p_team_id, v_user_id, p_amount, p_source, p_idempotency_key, 'accepted'
  )
  RETURNING id INTO v_new_bid_id;

  v_new_expires_at := NOW() + make_interval(secs => COALESCE(v_config.reset_on_bid_seconds, 15));

  UPDATE public.auction_sessions
  SET
    previous_bid_amount = CASE WHEN bid_count > 0 THEN current_bid_amount ELSE NULL END,
    previous_highest_team_id = CASE WHEN bid_count > 0 THEN current_highest_team_id ELSE NULL END,
    current_bid_amount = p_amount,
    current_highest_team_id = p_team_id,
    bid_count = bid_count + 1,
    timer_expires_at = v_new_expires_at,
    timer_paused_remaining_ms = NULL,
    version = version + 1,
    updated_at = NOW()
  WHERE id = p_session_id;

  INSERT INTO public.auction_events (org_id, session_id, event_type, actor_id, payload)
  VALUES (
    v_session.org_id, p_session_id, 'bid_placed', v_user_id,
    jsonb_build_object(
      'bid_id', v_new_bid_id,
      'player_id', v_player.id,
      'player_name', v_player.full_name,
      'team_id', v_team.id,
      'team_name', v_team.name,
      'team_short_code', v_team.short_code,
      'amount', p_amount,
      'source', p_source
    )
  );

  INSERT INTO public.auction_audit_logs (org_id, tournament_id, session_id, actor_id, actor_role, action, entity_type, entity_id, after_state)
  VALUES (
    v_session.org_id, v_session.tournament_id, p_session_id, v_user_id, p_source, 'PLACE_BID', 'auction_bid', v_new_bid_id,
    jsonb_build_object('team_id', p_team_id, 'player_id', v_player.id, 'amount', p_amount)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'bid_id', v_new_bid_id,
    'amount', p_amount,
    'team_id', p_team_id,
    'timer_expires_at', v_new_expires_at
  );
END;
$$;
