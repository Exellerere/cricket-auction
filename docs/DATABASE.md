# Database Architecture

## Core Entities (22 Tables)
1. `profiles` — User display identity and global role (`super_admin` | `user`).
2. `subscription_plans` — Commercial SaaS tiers (`free`, `pro_league`, `enterprise`).
3. `organisations` — Multi-tenant isolation root with branding and `external_ref`.
4. `organisation_memberships` — `org_admin` | `staff`.
5. `tournaments` — Tournament metadata, dates, venue, status, and `external_ref`.
6. `tournament_memberships` — `tournament_admin` | `auctioneer` | `viewer`.
7. `teams` — Franchise budgets, `remaining_purse`, `total_spent`, squad & overseas limits, RTM cards.
8. `team_memberships` — `team_owner` | `team_rep` with `can_bid` flag.
9. `players` — Org-scoped player profiles with `duplicate_fingerprint` and `external_ref`.
10. `player_categories` — Custom tournament categories & base prices.
11. `tournament_player_registrations` — Per-tournament registration, status lifecycle (`upcoming`, `in_auction`, `sold`, `unsold`, `withdrawn`, `retained`, `reopened`).
12. `auction_configs` — Configurable increment tiers, timers, RTM, unsold policies, currency.
13. `auction_rules` — Extensible custom rule JSONB entries.
14. `auction_sessions` — Live session state machine (`current_player_id`, `current_bid_amount`, `current_highest_team_id`, `timer_expires_at`, `version`).
15. `auction_player_queue` — Ordered queue per round.
16. `bids` — Idempotent bid ledger (`UNIQUE (session_id, idempotency_key)`).
17. `player_sales` — Atomic sale settlement with partial unique index `uq_active_player_sale_per_tournament`.
18. `team_squads` — Materialized tournament rosters (`UNIQUE (tournament_id, player_id)`).
19. `financial_transactions` — Immutable purse debit/credit ledger.
20. `auction_events` — Real-time activity stream.
21. `audit_logs` — Protected compliance and action history.
22. `notifications` — User/tournament alerts.
