# API & RPC Contracts

## REST Endpoints (`/api/v1`)
- `GET /api/v1/health`: Returns service health, API version, and Supabase configuration status.
- `GET /api/v1/integration/tournaments/:id`: Returns canonical JSON payload (`contractVersion: "1.0"`) containing tournament metadata, teams, and auctioned squad rosters for future CricketLive ingestion.

## PostgreSQL Atomic RPCs
- `rpc_place_bid(p_session_id, p_team_id, p_amount, p_idempotency_key, p_source)`
- `rpc_finalize_player_sale(p_session_id, p_outcome, p_rtm_team_id)`
- `rpc_activate_next_player(p_session_id, p_registration_id)`
- `rpc_toggle_session_pause(p_session_id, p_pause)`
- `rpc_undo_last_bid(p_session_id)`
- `rpc_reverse_player_sale(p_sale_id, p_reason, p_reopen_player)`
- `rpc_retain_player(p_tournament_id, p_registration_id, p_team_id, p_retained_price)`
