# Quality Assurance & Security Summary

## 1. Automated Unit & Stress Verification (`@auction/engine`)
- **Unit Test Suite (`npm run test --workspace=@auction/engine`)**: 6/6 tests passing covering tiered bid increments, opening bids, same-team outbid prevention, min squad reserve enforcement (`Max Safe Bid`), overseas limit, max squad limit, category limits, timer expiry, currency formatting, and deterministic queue generation.
- **Stress Simulation (`npm run test:stress --workspace=@auction/engine`)**: 180 players (130 sold, 50 unsold), 2,160 bid validations across 8 franchises — zero purse overdrafts, zero squad/overseas overflows, and exact `remainingPurse + totalSpent === initialBudget` balance invariants.

## 2. Database & Atomic RPC Verification (`qlyxrshcbqqpheyockqo`)
Verified inside an isolated rolled-back PostgreSQL transaction block:
- `auction_activate_next_player` transitions queued registration to `in_auction`, starts live session, and sets UTC `timer_expires_at`.
- `auction_place_bid` enforces row locks (`FOR UPDATE`), idempotency key deduplication, self-outbid rejection, tiered minimum increment rejection, squad/overseas/category limits, and Max Safe Bid reserve checks.
- `auction_finalize_player_sale` atomically creates `auction_sales`, inserts `auction_squads`, debits `auction_teams.remaining_purse`, increments `total_spent`, logs `auction_transactions`, and updates registration status.
- `auction_reverse_player_sale` atomically refunds team purse, deletes `auction_squads` record, marks `is_reversed = TRUE`, reopens player, and writes an immutable `auction_audit_logs` entry.

## 3. Security & Permissions Summary
- **Isolation**: All 22 auction tables (`auction_*`), 5 storage buckets (`auction-*`), and 8 Realtime tables are completely separated from CricketLive (`profiles`, `career_saves`, `cricket_*`).
- **RLS**: Row Level Security enabled on all 22 `auction_*` tables. Organisation and tournament access checked via `SECURITY DEFINER` membership functions (`SET search_path = public`).
- **RPC Hardening**: `EXECUTE` revoked from `PUBLIC` and `anon` on all 7 mutating `auction_*` RPCs (`granted` to `authenticated` only), with internal actor role verification (`auctioneer`, `tournament_admin`, `org_admin`, or `team_rep` with `can_bid = TRUE`).
- **Secrets**: Service role keys are never exposed in `NEXT_PUBLIC_*` variables or client bundles, and `.env.local` is gitignored.
