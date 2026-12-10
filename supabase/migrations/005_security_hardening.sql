-- Migration 005: Function Search Path Pinning & RPC Execute Hardening

ALTER FUNCTION public.auction_compute_required_increment(NUMERIC, JSONB, NUMERIC)
  SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.auction_place_bid(UUID, UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auction_place_bid(UUID, UUID, NUMERIC, TEXT, TEXT) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.auction_finalize_player_sale(UUID, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auction_finalize_player_sale(UUID, TEXT, UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.auction_activate_next_player(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auction_activate_next_player(UUID, UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.auction_toggle_session_pause(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auction_toggle_session_pause(UUID, BOOLEAN) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.auction_undo_last_bid(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auction_undo_last_bid(UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.auction_reverse_player_sale(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auction_reverse_player_sale(UUID, TEXT, BOOLEAN) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.auction_retain_player(UUID, UUID, UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auction_retain_player(UUID, UUID, UUID, NUMERIC) TO authenticated;
