-- Migration 007: Fix auction_tournaments INSERT...RETURNING RLS & resilient queue fallback
-- Safe & additive only: never touches CricketLive tables.

-- 1. Fix auction_tournaments SELECT policy so INSERT ... RETURNING * passes immediately
-- for org members / creator before post-insert statement snapshot commits.
DROP POLICY IF EXISTS auction_tournaments_select ON public.auction_tournaments;
CREATE POLICY auction_tournaments_select ON public.auction_tournaments
  FOR SELECT USING (
    public.auction_is_org_member(org_id)
    OR created_by = auth.uid()
    OR public.auction_is_tournament_member(id)
    OR status IN ('auction_live', 'completed')
  );

-- 2. Upgrade auction_activate_next_player: if queue has no 'queued' items in current round,
-- auto-pull any unqueued 'upcoming' or 'reopened' registrations for the tournament so late
-- player registrations still enter the auction smoothly.
CREATE OR REPLACE FUNCTION public.auction_activate_next_player(
  p_session_id UUID,
  p_registration_id UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session public.auction_sessions%ROWTYPE;
  v_config public.auction_configurations%ROWTYPE;
  v_queue public.auction_player_queue%ROWTYPE;
  v_reg public.auction_player_registrations%ROWTYPE;
  v_player public.auction_players%ROWTYPE;
  v_next_order INTEGER;
  v_expires TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_session FROM public.auction_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.auction_is_operator(v_session.tournament_id) THEN
    RAISE EXCEPTION 'Only auction operators may advance the queue';
  END IF;
  IF v_session.current_registration_id IS NOT NULL THEN
    RAISE EXCEPTION 'Finish or skip the current active player before bringing the next player';
  END IF;

  SELECT * INTO v_config FROM public.auction_configurations WHERE id = v_session.config_id;

  IF p_registration_id IS NOT NULL THEN
    SELECT * INTO v_reg
    FROM public.auction_player_registrations
    WHERE id = p_registration_id AND tournament_id = v_session.tournament_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Registration not found'; END IF;

    SELECT * INTO v_queue FROM public.auction_player_queue
    WHERE session_id = p_session_id AND registration_id = p_registration_id AND round_number = v_session.round_number
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT COALESCE(MAX(order_index), 0) + 1 INTO v_next_order
      FROM public.auction_player_queue
      WHERE session_id = p_session_id AND round_number = v_session.round_number;

      INSERT INTO public.auction_player_queue (session_id, registration_id, order_index, round_number, state)
      VALUES (p_session_id, p_registration_id, v_next_order, v_session.round_number, 'active')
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
      -- Fallback: pull any upcoming/reopened registration not already active/completed in this round
      SELECT r.* INTO v_reg
      FROM public.auction_player_registrations r
      WHERE r.tournament_id = v_session.tournament_id
        AND r.status IN ('upcoming', 'reopened')
        AND NOT EXISTS (
          SELECT 1 FROM public.auction_player_queue q
          WHERE q.session_id = p_session_id
            AND q.round_number = v_session.round_number
            AND q.registration_id = r.id
            AND q.state IN ('active', 'completed')
        )
      ORDER BY r.manual_order_index ASC NULLS LAST, r.base_price DESC, r.created_at ASC
      LIMIT 1
      FOR UPDATE;

      IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'empty_queue', true, 'message', 'No more queued players in this round');
      END IF;

      SELECT COALESCE(MAX(order_index), 0) + 1 INTO v_next_order
      FROM public.auction_player_queue
      WHERE session_id = p_session_id AND round_number = v_session.round_number;

      INSERT INTO public.auction_player_queue (session_id, registration_id, order_index, round_number, state)
      VALUES (p_session_id, v_reg.id, v_next_order, v_session.round_number, 'active')
      ON CONFLICT (session_id, registration_id, round_number) DO UPDATE SET state = 'active'
      RETURNING * INTO v_queue;
    ELSE
      UPDATE public.auction_player_queue SET state = 'active' WHERE id = v_queue.id;
      SELECT * INTO v_reg FROM public.auction_player_registrations WHERE id = v_queue.registration_id FOR UPDATE;
    END IF;
  END IF;

  SELECT * INTO v_player FROM public.auction_players WHERE id = v_reg.player_id;

  UPDATE public.auction_player_registrations
  SET status = CASE WHEN status = 'reopened' THEN 'reopened' ELSE 'in_auction' END, updated_at = NOW()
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

  UPDATE public.auction_tournaments SET status = 'auction_live', updated_at = NOW()
  WHERE id = v_session.tournament_id AND status IN ('draft', 'registration_open');

  INSERT INTO public.auction_events (org_id, session_id, event_type, actor_id, payload)
  VALUES (
    v_session.org_id, p_session_id, 'player_on_block', v_user_id,
    jsonb_build_object('player_id', v_player.id, 'player_name', v_player.full_name, 'base_price', v_reg.base_price)
  );

  RETURN jsonb_build_object('ok', true, 'registration_id', v_reg.id, 'player_id', v_player.id, 'timer_expires_at', v_expires);
END;
$$;
