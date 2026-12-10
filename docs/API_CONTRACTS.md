# API & RPC Contracts

## REST Endpoints (`/api/v1`)
- `GET /api/v1/health`: Returns service health, API version, and Supabase configuration status.
- `GET /api/v1/integration/tournaments/:id`: Returns canonical JSON payload (`contractVersion: "1.0"`) containing `auction_tournaments` metadata, `auction_teams`, and `auction_squads` rosters for future CricketLive ingestion.

## PostgreSQL Atomic RPCs (`auction_*`)
- `auction_place_bid(p_session_id, p_team_id, p_amount, p_idempotency_key, p_source)`
- `auction_finalize_player_sale(p_session_id, p_outcome, p_rtm_team_id)`
- `auction_activate_next_player(p_session_id, p_registration_id)`
- `auction_toggle_session_pause(p_session_id, p_pause)`
- `auction_undo_last_bid(p_session_id)`
- `auction_reverse_player_sale(p_sale_id, p_reason, p_reopen_player)`
- `auction_retain_player(p_tournament_id, p_registration_id, p_team_id, p_retained_price)`
