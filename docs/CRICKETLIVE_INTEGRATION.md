# Future CricketLive Integration Strategy

## Shared Supabase, Independent Applications
- **CricketLive**: Separate GitHub repo, separate Vercel deployment, uses `profiles`, `cricket_saves`, `cricket_matches`, `cricket_tournaments`, `cricket_player_stats`, `cricket_deliveries`.
- **Auction Platform**: Separate GitHub repo (`Exellerere/cricket-auction`), separate Vercel deployment, uses isolated `auction_*` tables, `auction_*` RPCs, and `auction-*` storage buckets on the same Supabase project (`qlyxrshcbqqpheyockqo`).

## Integration-Ready Design
1. **Shared Auth Instance**: Both apps connect to the same Supabase Auth (`auth.users`). Existing CricketLive users automatically get an `auction_profiles` record via backfill and the dedicated `on_auth_user_created_auction` trigger without disturbing CricketLive's `on_auth_user_created`.
2. **Foreign Integration Keys**: `auction_tournaments.cricketlive_tournament_id` and `external_ref` columns on `auction_organisations`, `auction_tournaments`, `auction_teams`, and `auction_players` support clean linking without altering CricketLive's schema today.
3. **Versioned Integration Contract**: `GET /api/v1/integration/tournaments/:id` exports canonical team and squad payloads ready for CricketLive's `TeamSquadConfig` and `StoredTournament` models.

## Resource & Scaling Recommendation
Current shared database footprint is ~13 MB (~2.6% of 500 MB free limit). For high-traffic commercial leagues (>200 concurrent Realtime viewers/bidders per session or >1 GB of media), upgrade Supabase project `qlyxrshcbqqpheyockqo` to Pro to raise Realtime connection/message quotas and storage capacity.
