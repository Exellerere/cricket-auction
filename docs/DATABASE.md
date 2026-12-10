# Database Architecture (Shared Supabase Isolation Model)

## Shared Project Inspection Summary (`qlyxrshcbqqpheyockqo`)
- **Existing CricketLive Tables (Untouched):** `profiles`, `career_saves`, `cricket_saves`, `cricket_matches`, `cricket_tournaments`, `cricket_player_stats`, `cricket_deliveries`.
- **Existing Auth Trigger (Untouched):** `on_auth_user_created` and `auto_confirm_user()`.
- **Pre-migration Capacity:** 13 MB database size (~2.6% of 500 MB free limit), 12 auth users, 0 storage buckets, 0 tables in `supabase_realtime` publication.

## Isolated Auction Module (22 Dedicated `auction_*` Tables)
1. `auction_profiles` — Dedicated auction user profile (preserves CricketLive `public.profiles`).
2. `auction_subscription_plans` — Commercial SaaS tiers (`free`, `pro_league`, `enterprise`).
3. `auction_organisations` — Multi-tenant isolation root with branding and `external_ref`.
4. `auction_organisation_members` — `org_admin` | `staff`.
5. `auction_tournaments` — Tournament metadata, dates, venue, status, `cricketlive_tournament_id`, `external_ref`.
6. `auction_tournament_members` — `tournament_admin` | `auctioneer` | `viewer`.
7. `auction_teams` — Franchise budgets, `remaining_purse`, `total_spent`, squad & overseas limits, RTM cards.
8. `auction_team_members` — `team_owner` | `team_rep` with `can_bid` flag.
9. `auction_players` — Org-scoped player profiles with `duplicate_fingerprint` and `external_ref`.
10. `auction_player_categories` — Custom tournament categories & base prices.
11. `auction_player_registrations` — Per-tournament registration and status lifecycle.
12. `auction_configurations` — Configurable increment tiers, timers, RTM, unsold policies, currency.
13. `auction_rules` — Extensible custom rule JSONB entries.
14. `auction_sessions` — Live session state machine (`current_player_id`, `current_bid_amount`, `current_highest_team_id`, `timer_expires_at`, `version`).
15. `auction_player_queue` — Ordered queue per round.
16. `auction_bids` — Idempotent bid ledger (`UNIQUE (session_id, idempotency_key)`).
17. `auction_sales` — Atomic sale settlement with partial unique index `uq_auction_active_sale_per_tournament`.
18. `auction_squads` — Materialized tournament rosters (`UNIQUE (tournament_id, player_id)`).
19. `auction_transactions` — Immutable purse debit/credit ledger.
20. `auction_events` — Real-time activity stream.
21. `auction_audit_logs` — Protected compliance and action history.
22. `auction_notifications` — User/tournament alerts.

## Isolated Storage Buckets
`auction-org-logos`, `auction-tournament-logos`, `auction-team-logos`, `auction-player-photos`, `auction-reports`.
