-- Migration 003: Server-Authoritative Atomic Auction RPCs (Concurrency & Race-Condition Safe)

-- Helper: Compute required increment from config JSONB tiers
CREATE OR REPLACE FUNCTION public.compute_required_increment(
  p_current_bid NUMERIC,
  p_tiers JSONB,
  p_fallback NUMERIC
)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_tier JSONB;
  v_up_to NUMERIC;
  v_inc NUMERIC;
BEGIN
  IF p_tiers IS NULL OR jsonb_array_length(p_tiers) = 0 THEN
    RETURN GREATEST(1, COALESCE(p_fallback, 1));
  END IF;

  FOR v_tier IN
    SELECT elem FROM jsonb_array_elements(p_tiers) AS elem
    ORDER BY NULLIF(elem->>'upToAmount', '')::NUMERIC ASC NULLS LAST
  LOOP
    v_up_to := NULLIF(v_tier->>'upToAmount', '')::NUMERIC;
    v_inc := NULLIF(v_tier->>'increment', '')::NUMERIC;
    IF v_up_to IS NULL OR p_current_bid < v_up_to THEN
      RETURN GREATEST(1, COALESCE(v_inc, p_fallback, 1));
    END IF;
  END LOOP;

  RETURN GREATEST(1, COALESCE(p_fallback, 1));
END;
$$;

-- 1. Atomic Bid Placement RPC
CREATE OR REPLACE FUNCTION public.rpc_place_bid(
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
  v_config public.auction_configs%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_reg public.tournament_player_registrations%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_existing_bid public.bids%ROWTYPE;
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

  -- Idempotency guard (if already processed, return success without duplicating)
  SELECT * INTO v_existing_bid
  FROM public.bids
  WHERE session_id = p_session_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'idempotent', true, 'bid_id', v_existing_bid.id, 'amount', v_existing_bid.amount);
  END IF;

  -- Acquire row lock on session
  SELECT * INTO v_session
  FROM public.auction_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction session not found';
  END IF;

  IF v_session.status <> 'live' THEN
    RAISE EXCEPTION 'Auction session is not live (current status: %)', v_session.status;
  END IF;

  IF v_session.current_registration_id IS NULL OR v_session.current_player_id IS NULL THEN
    RAISE EXCEPTION 'No active player on the auction block';
  END IF;

  SELECT * INTO v_config FROM public.auction_configs WHERE id = v_session.config_id;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id AND tournament_id = v_session.tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found in this tournament';
  END IF;

  -- Authorisation check
  v_is_operator := public.is_auction_operator(v_session.tournament_id);
  v_is_team_bidder := EXISTS (
    SELECT 1 FROM public.team_memberships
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

  -- Timer enforcement for team_rep
  IF p_source = 'team_rep' AND v_session.timer_expires_at IS NOT NULL AND NOW() > v_session.timer_expires_at THEN
    RAISE EXCEPTION 'Bidding timer has expired for this player';
  END IF;

  -- Load active registration & player
  SELECT * INTO v_reg FROM public.tournament_player_registrations WHERE id = v_session.current_registration_id FOR UPDATE;
  SELECT * INTO v_player FROM public.players WHERE id = v_session.current_player_id;

  IF v_reg.status NOT IN ('in_auction', 'reopened') THEN
    RAISE EXCEPTION 'Active player is no longer eligible for bidding (status: %)', v_reg.status;
  END IF;

  -- Prevent same team consecutive outbidding
  IF v_session.bid_count > 0 AND v_session.current_highest_team_id = p_team_id AND p_source <> 'rtm' THEN
    RAISE EXCEPTION '% already holds the highest bid', v_team.name;
  END IF;

  -- Squad & Overseas & Category checks
  SELECT COUNT(*), COUNT(*) FILTER (WHERE is_overseas), COUNT(*) FILTER (WHERE category_name = v_reg.category_name)
  INTO v_squad_count, v_overseas_count, v_category_count
  FROM public.team_squads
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

  -- Minimum bid & increment check
  IF v_session.bid_count = 0 OR v_session.current_bid_amount <= 0 THEN
    v_req_increment := 0;
    v_req_min_bid := GREATEST(0, v_reg.base_price);
  ELSE
    v_req_increment := public.compute_required_increment(v_session.current_bid_amount, v_config.increment_tiers, v_config.min_bid_increment);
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

  -- Min squad reserve check
  IF v_config.enforce_min_squad_reserve THEN
    SELECT COALESCE(MIN(base_price), v_config.default_base_price)
    INTO v_min_pool_base
    FROM public.tournament_player_registrations
    WHERE tournament_id = v_session.tournament_id AND status IN ('upcoming', 'reopened', 'in_auction');

    v_slots_after_this := GREATEST(0, v_team.min_squad_size - (v_squad_count + 1));
    v_max_safe_bid := GREATEST(0, v_team.remaining_purse - (v_slots_after_this * COALESCE(v_min_pool_base, 0)));
    IF p_amount > v_max_safe_bid THEN
      RAISE EXCEPTION 'Bid exceeds Max Safe Bid (%) required to retain minimum squad reserve', v_max_safe_bid;
    END IF;
  END IF;

  -- Insert accepted bid
  INSERT INTO public.bids (
    org_id, session_id, queue_item_id, registration_id, player_id, team_id,
    placed_by_user_id, amount, bid_source, idempotency_key, status
  )
  VALUES (
    v_session.org_id, p_session_id, v_session.current_queue_item_id, v_session.current_registration_id,
    v_session.current_player_id, p_team_id, v_user_id, p_amount, p_source, p_idempotency_key, 'accepted'
  )
  RETURNING id INTO v_new_bid_id;

  -- Reset server-authoritative timer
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

  INSERT INTO public.audit_logs (org_id, tournament_id, session_id, actor_id, actor_role, action, entity_type, entity_id, after_state)
  VALUES (
    v_session.org_id, v_session.tournament_id, p_session_id, v_user_id, p_source, 'PLACE_BID', 'bid', v_new_bid_id,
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

-- 2. Atomic Sale / Unsold / Withdrawn Settlement RPC
CREATE OR REPLACE FUNCTION public.rpc_finalize_player_sale(
  p_session_id UUID,
  p_outcome TEXT, -- 'sold' | 'unsold' | 'withdrawn' | 'rtm'
  p_rtm_team_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session public.auction_sessions%ROWTYPE;
  v_reg public.tournament_player_registrations%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_winning_team_id UUID;
  v_final_price NUMERIC;
  v_sale_id UUID;
  v_new_balance NUMERIC;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;

  IF NOT public.is_auction_operator(v_session.tournament_id) THEN
    RAISE EXCEPTION 'Only authorised auctioneers or tournament admins can finalise a player';
  END IF;

  IF v_session.current_registration_id IS NULL THEN
    RAISE EXCEPTION 'No active player on the auction block';
  END IF;

  SELECT * INTO v_reg FROM public.tournament_player_registrations WHERE id = v_session.current_registration_id FOR UPDATE;
  SELECT * INTO v_player FROM public.players WHERE id = v_session.current_player_id;

  IF p_outcome IN ('sold', 'rtm') THEN
    v_winning_team_id := CASE WHEN p_outcome = 'rtm' AND p_rtm_team_id IS NOT NULL THEN p_rtm_team_id ELSE v_session.current_highest_team_id END;
    v_final_price := v_session.current_bid_amount;

    IF v_winning_team_id IS NULL OR v_final_price <= 0 THEN
      RAISE EXCEPTION 'Cannot mark player sold without a valid winning bid';
    END IF;

    SELECT * INTO v_team FROM public.teams WHERE id = v_winning_team_id FOR UPDATE;
    IF v_team.remaining_purse < v_final_price THEN
      RAISE EXCEPTION 'Winning team does not have enough remaining purse';
    END IF;

    v_new_balance := v_team.remaining_purse - v_final_price;

    INSERT INTO public.player_sales (
      org_id, session_id, tournament_id, registration_id, player_id, team_id,
      sold_price, sale_type, sold_by
    )
    VALUES (
      v_session.org_id, p_session_id, v_session.tournament_id, v_reg.id, v_player.id, v_winning_team_id,
      v_final_price, CASE WHEN p_outcome = 'rtm' THEN 'rtm' ELSE 'auction' END, v_user_id
    )
    RETURNING id INTO v_sale_id;

    INSERT INTO public.team_squads (
      org_id, tournament_id, team_id, player_id, registration_id, player_sale_id,
      acquired_price, acquisition_type, category_name, is_overseas
    )
    VALUES (
      v_session.org_id, v_session.tournament_id, v_winning_team_id, v_player.id, v_reg.id, v_sale_id,
      v_final_price, CASE WHEN p_outcome = 'rtm' THEN 'rtm' ELSE 'auction' END, v_reg.category_name, (v_player.player_origin = 'overseas')
    );

    UPDATE public.teams
    SET
      remaining_purse = v_new_balance,
      total_spent = total_spent + v_final_price,
      rtm_remaining = CASE WHEN p_outcome = 'rtm' THEN GREATEST(0, rtm_remaining - 1) ELSE rtm_remaining END,
      updated_at = NOW()
    WHERE id = v_winning_team_id;

    INSERT INTO public.financial_transactions (
      org_id, tournament_id, team_id, session_id, player_sale_id,
      tx_type, amount, balance_after, note, created_by
    )
    VALUES (
      v_session.org_id, v_session.tournament_id, v_winning_team_id, p_session_id, v_sale_id,
      'player_purchase', -v_final_price, v_new_balance, 'Player sold: ' || v_player.full_name, v_user_id
    );

    UPDATE public.tournament_player_registrations SET status = 'sold', updated_at = NOW() WHERE id = v_reg.id;

  ELSIF p_outcome IN ('unsold', 'withdrawn') THEN
    INSERT INTO public.player_sales (
      org_id, session_id, tournament_id, registration_id, player_id, team_id,
      sold_price, sale_type, sold_by
    )
    VALUES (
      v_session.org_id, p_session_id, v_session.tournament_id, v_reg.id, v_player.id, NULL,
      0, p_outcome, v_user_id
    )
    RETURNING id INTO v_sale_id;

    UPDATE public.tournament_player_registrations SET status = p_outcome, updated_at = NOW() WHERE id = v_reg.id;
  ELSE
    RAISE EXCEPTION 'Unsupported outcome: %', p_outcome;
  END IF;

  IF v_session.current_queue_item_id IS NOT NULL THEN
    UPDATE public.auction_player_queue SET state = 'completed' WHERE id = v_session.current_queue_item_id;
  END IF;

  UPDATE public.auction_sessions
  SET
    current_queue_item_id = NULL,
    current_registration_id = NULL,
    current_player_id = NULL,
    current_bid_amount = 0,
    current_highest_team_id = NULL,
    previous_bid_amount = NULL,
    previous_highest_team_id = NULL,
    bid_count = 0,
    timer_expires_at = NULL,
    timer_paused_remaining_ms = NULL,
    version = version + 1,
    updated_at = NOW()
  WHERE id = p_session_id;

  INSERT INTO public.auction_events (org_id, session_id, event_type, actor_id, payload)
  VALUES (
    v_session.org_id, p_session_id,
    CASE WHEN p_outcome IN ('sold', 'rtm') THEN 'player_sold' ELSE 'player_' || p_outcome END,
    v_user_id,
    jsonb_build_object(
      'sale_id', v_sale_id,
      'player_id', v_player.id,
      'player_name', v_player.full_name,
      'team_id', v_winning_team_id,
      'team_name', v_team.name,
      'sold_price', COALESCE(v_final_price, 0),
      'outcome', p_outcome
    )
  );

  INSERT INTO public.audit_logs (org_id, tournament_id, session_id, actor_id, actor_role, action, entity_type, entity_id, after_state)
  VALUES (
    v_session.org_id, v_session.tournament_id, p_session_id, v_user_id, 'auctioneer', 'FINALIZE_PLAYER_' || UPPER(p_outcome), 'player_sale', v_sale_id,
    jsonb_build_object('player_id', v_player.id, 'team_id', v_winning_team_id, 'sold_price', COALESCE(v_final_price, 0))
  );

  RETURN jsonb_build_object('ok', true, 'sale_id', v_sale_id, 'outcome', p_outcome);
END;
$$;

-- 3. Bring Next Player Onto the Block (or specific registration)
CREATE OR REPLACE FUNCTION public.rpc_activate_next_player(
  p_session_id UUID,
  p_registration_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session public.auction_sessions%ROWTYPE;
  v_config public.auction_configs%ROWTYPE;
  v_queue public.auction_player_queue%ROWTYPE;
  v_reg public.tournament_player_registrations%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_expires TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_session FROM public.auction_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.is_auction_operator(v_session.tournament_id) THEN
    RAISE EXCEPTION 'Only auction operators may advance the queue';
  END IF;

  IF v_session.current_registration_id IS NOT NULL THEN
    RAISE EXCEPTION 'Finish or skip the current active player before bringing the next player';
  END IF;

  SELECT * INTO v_config FROM public.auction_configs WHERE id = v_session.config_id;

  IF p_registration_id IS NOT NULL THEN
    SELECT * INTO v_reg FROM public.tournament_player_registrations WHERE id = p_registration_id AND tournament_id = v_session.tournament_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Registration not found'; END IF;

    SELECT * INTO v_queue FROM public.auction_player_queue
    WHERE session_id = p_session_id AND registration_id = p_registration_id AND round_number = v_session.round_number
    LIMIT 1;

    IF NOT FOUND THEN
      INSERT INTO public.auction_player_queue (session_id, registration_id, order_index, round_number, state)
      VALUES (p_session_id, p_registration_id, 9999, v_session.round_number, 'active')
      RETURNING * INTO v_queue;
    ELSE
      UPDATE public.auction_player_queue SET state = 'active' WHERE id = v_queue.id;
    END IF;
  ELSE
    SELECT * INTO v_queue
    FROM public.auction_player_queue
    WHERE session_id = p_session_id AND round_number = v_session.round_number AND state = 'queued'
    ORDER BY order_index ASC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'empty_queue', true, 'message', 'No more queued players in this round');
    END IF;

    UPDATE public.auction_player_queue SET state = 'active' WHERE id = v_queue.id;
    SELECT * INTO v_reg FROM public.tournament_player_registrations WHERE id = v_queue.registration_id FOR UPDATE;
  END IF;

  SELECT * INTO v_player FROM public.players WHERE id = v_reg.player_id;

  UPDATE public.tournament_player_registrations
  SET status = CASE WHEN status = 'reopened' THEN 'reopened' ELSE 'in_auction' END,
      updated_at = NOW()
  WHERE id = v_reg.id;

  v_expires := NOW() + make_interval(secs => COALESCE(v_config.timer_seconds, 20));

  UPDATE public.auction_sessions
  SET
    status = 'live',
    started_at = COALESCE(started_at, NOW()),
    current_queue_item_id = v_queue.id,
    current_registration_id = v_reg.id,
    current_player_id = v_player.id,
    current_bid_amount = 0,
    current_highest_team_id = NULL,
    previous_bid_amount = NULL,
    previous_highest_team_id = NULL,
    bid_count = 0,
    timer_expires_at = v_expires,
    timer_paused_remaining_ms = NULL,
    version = version + 1,
    updated_at = NOW()
  WHERE id = p_session_id;

  UPDATE public.tournaments SET status = 'auction_live', updated_at = NOW()
  WHERE id = v_session.tournament_id AND status IN ('draft', 'registration_open');

  INSERT INTO public.auction_events (org_id, session_id, event_type, actor_id, payload)
  VALUES (
    v_session.org_id, p_session_id, 'player_on_block', v_user_id,
    jsonb_build_object('player_id', v_player.id, 'player_name', v_player.full_name, 'base_price', v_reg.base_price)
  );

  RETURN jsonb_build_object('ok', true, 'registration_id', v_reg.id, 'player_id', v_player.id, 'timer_expires_at', v_expires);
END;
$$;

-- 4. Pause / Resume Session & Server Timer
CREATE OR REPLACE FUNCTION public.rpc_toggle_session_pause(
  p_session_id UUID,
  p_pause BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session public.auction_sessions%ROWTYPE;
  v_remaining_ms INTEGER;
  v_new_expires TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_session FROM public.auction_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.is_auction_operator(v_session.tournament_id) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  IF p_pause THEN
    v_remaining_ms := CASE
      WHEN v_session.timer_expires_at IS NOT NULL THEN
        GREATEST(1000, EXTRACT(EPOCH FROM (v_session.timer_expires_at - NOW()))::INTEGER * 1000)
      ELSE NULL
    END;
    UPDATE public.auction_sessions
    SET status = 'paused', timer_paused_remaining_ms = v_remaining_ms, timer_expires_at = NULL, version = version + 1, updated_at = NOW()
    WHERE id = p_session_id;
  ELSE
    v_new_expires := CASE
      WHEN v_session.timer_paused_remaining_ms IS NOT NULL THEN
        NOW() + (v_session.timer_paused_remaining_ms || ' milliseconds')::INTERVAL
      ELSE NOW() + INTERVAL '15 seconds'
    END;
    UPDATE public.auction_sessions
    SET status = 'live', timer_expires_at = v_new_expires, timer_paused_remaining_ms = NULL, version = version + 1, updated_at = NOW()
    WHERE id = p_session_id;
  END IF;

  INSERT INTO public.auction_events (org_id, session_id, event_type, actor_id, payload)
  VALUES (v_session.org_id, p_session_id, CASE WHEN p_pause THEN 'session_paused' ELSE 'session_resumed' END, v_user_id, '{}'::jsonb);

  RETURN jsonb_build_object('ok', true, 'status', CASE WHEN p_pause THEN 'paused' ELSE 'live' END);
END;
$$;

-- 5. Undo Last Bid on Current Active Player
CREATE OR REPLACE FUNCTION public.rpc_undo_last_bid(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session public.auction_sessions%ROWTYPE;
  v_last_bid public.bids%ROWTYPE;
  v_prev_bid public.bids%ROWTYPE;
  v_prev_prev_bid public.bids%ROWTYPE;
BEGIN
  SELECT * INTO v_session FROM public.auction_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.is_auction_operator(v_session.tournament_id) THEN
    RAISE EXCEPTION 'Only auction operators can undo bids';
  END IF;
  IF v_session.current_registration_id IS NULL THEN
    RAISE EXCEPTION 'No active player on the block';
  END IF;

  SELECT * INTO v_last_bid
  FROM public.bids
  WHERE session_id = p_session_id AND registration_id = v_session.current_registration_id AND status = 'accepted'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No bids to undo for current player';
  END IF;

  UPDATE public.bids SET status = 'reverted' WHERE id = v_last_bid.id;

  SELECT * INTO v_prev_bid
  FROM public.bids
  WHERE session_id = p_session_id AND registration_id = v_session.current_registration_id AND status = 'accepted'
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    SELECT * INTO v_prev_prev_bid
    FROM public.bids
    WHERE session_id = p_session_id AND registration_id = v_session.current_registration_id AND status = 'accepted'
      AND id <> v_prev_bid.id
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  UPDATE public.auction_sessions
  SET
    current_bid_amount = COALESCE(v_prev_bid.amount, 0),
    current_highest_team_id = v_prev_bid.team_id,
    previous_bid_amount = v_prev_prev_bid.amount,
    previous_highest_team_id = v_prev_prev_bid.team_id,
    bid_count = GREATEST(0, bid_count - 1),
    timer_expires_at = NOW() + INTERVAL '15 seconds',
    version = version + 1,
    updated_at = NOW()
  WHERE id = p_session_id;

  INSERT INTO public.audit_logs (org_id, tournament_id, session_id, actor_id, actor_role, action, entity_type, entity_id, before_state)
  VALUES (
    v_session.org_id, v_session.tournament_id, p_session_id, v_user_id, 'auctioneer', 'UNDO_BID', 'bid', v_last_bid.id,
    jsonb_build_object('reverted_amount', v_last_bid.amount, 'team_id', v_last_bid.team_id)
  );

  RETURN jsonb_build_object('ok', true, 'reverted_bid_id', v_last_bid.id, 'restored_amount', COALESCE(v_prev_bid.amount, 0));
END;
$$;

-- 6. Authorised Sale Reversal (Refunds Purse, Removes Squad Entry, Reopens Player)
CREATE OR REPLACE FUNCTION public.rpc_reverse_player_sale(
  p_sale_id UUID,
  p_reason TEXT,
  p_reopen_player BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_sale public.player_sales%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_new_balance NUMERIC;
BEGIN
  SELECT * INTO v_sale FROM public.player_sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale record not found'; END IF;
  IF NOT public.is_tournament_admin(v_sale.tournament_id) THEN
    RAISE EXCEPTION 'Only tournament or org admins can reverse a completed sale';
  END IF;
  IF v_sale.is_reversed THEN
    RAISE EXCEPTION 'Sale has already been reversed';
  END IF;

  IF v_sale.team_id IS NOT NULL AND v_sale.sold_price > 0 THEN
    SELECT * INTO v_team FROM public.teams WHERE id = v_sale.team_id FOR UPDATE;
    v_new_balance := v_team.remaining_purse + v_sale.sold_price;

    UPDATE public.teams
    SET
      remaining_purse = v_new_balance,
      total_spent = GREATEST(0, total_spent - v_sale.sold_price),
      rtm_remaining = CASE WHEN v_sale.sale_type = 'rtm' THEN rtm_remaining + 1 ELSE rtm_remaining END,
      updated_at = NOW()
    WHERE id = v_sale.team_id;

    DELETE FROM public.team_squads WHERE player_sale_id = v_sale.id;

    INSERT INTO public.financial_transactions (
      org_id, tournament_id, team_id, session_id, player_sale_id,
      tx_type, amount, balance_after, note, created_by
    )
    VALUES (
      v_sale.org_id, v_sale.tournament_id, v_sale.team_id, v_sale.session_id, v_sale.id,
      'reversal_refund', v_sale.sold_price, v_new_balance, 'Reversed sale: ' || COALESCE(p_reason, 'Admin correction'), v_user_id
    );
  END IF;

  UPDATE public.player_sales
  SET is_reversed = TRUE, reversed_at = NOW(), reversed_by = v_user_id, reversed_reason = p_reason
  WHERE id = v_sale.id;

  UPDATE public.tournament_player_registrations
  SET status = CASE WHEN p_reopen_player THEN 'reopened' ELSE 'upcoming' END, updated_at = NOW()
  WHERE id = v_sale.registration_id;

  INSERT INTO public.audit_logs (org_id, tournament_id, session_id, actor_id, actor_role, action, entity_type, entity_id, after_state)
  VALUES (
    v_sale.org_id, v_sale.tournament_id, v_sale.session_id, v_user_id, 'tournament_admin', 'REVERSE_PLAYER_SALE', 'player_sale', v_sale.id,
    jsonb_build_object('reason', p_reason, 'reopened', p_reopen_player, 'refunded_amount', v_sale.sold_price)
  );

  RETURN jsonb_build_object('ok', true, 'reversed_sale_id', v_sale.id);
END;
$$;

-- 7. Atomic Pre-Auction Retention / Pre-Selection RPC
CREATE OR REPLACE FUNCTION public.rpc_retain_player(
  p_tournament_id UUID,
  p_registration_id UUID,
  p_team_id UUID,
  p_retained_price NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_team public.teams%ROWTYPE;
  v_reg public.tournament_player_registrations%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_new_balance NUMERIC;
BEGIN
  IF NOT public.is_tournament_admin(p_tournament_id) THEN
    RAISE EXCEPTION 'Only tournament admins can assign retentions';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id AND tournament_id = p_tournament_id FOR UPDATE;
  SELECT * INTO v_reg FROM public.tournament_player_registrations WHERE id = p_registration_id AND tournament_id = p_tournament_id FOR UPDATE;
  SELECT * INTO v_player FROM public.players WHERE id = v_reg.player_id;

  IF v_reg.status IN ('sold', 'retained') THEN
    RAISE EXCEPTION 'Player already assigned to a squad';
  END IF;
  IF v_team.remaining_purse < p_retained_price THEN
    RAISE EXCEPTION 'Insufficient team purse for retention';
  END IF;

  v_new_balance := v_team.remaining_purse - p_retained_price;

  UPDATE public.teams
  SET remaining_purse = v_new_balance, total_spent = total_spent + p_retained_price, updated_at = NOW()
  WHERE id = p_team_id;

  UPDATE public.tournament_player_registrations
  SET status = 'retained', retained_team_id = p_team_id, retained_price = p_retained_price, updated_at = NOW()
  WHERE id = p_registration_id;

  INSERT INTO public.team_squads (
    org_id, tournament_id, team_id, player_id, registration_id,
    acquired_price, acquisition_type, category_name, is_overseas
  )
  VALUES (
    v_team.org_id, p_tournament_id, p_team_id, v_player.id, p_registration_id,
    p_retained_price, 'retained', v_reg.category_name, (v_player.player_origin = 'overseas')
  );

  INSERT INTO public.financial_transactions (
    org_id, tournament_id, team_id, tx_type, amount, balance_after, note, created_by
  )
  VALUES (
    v_team.org_id, p_tournament_id, p_team_id, 'player_purchase', -p_retained_price, v_new_balance,
    'Retained player: ' || v_player.full_name, v_user_id
  );

  RETURN jsonb_build_object('ok', true);
END;
$$;
