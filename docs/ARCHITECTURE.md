# Cricket Auction Platform — System Architecture

## Overview
`cricket-auction-platform` is an independent, multi-organisation commercial SaaS application designed with exact visual and architectural parity with CricketLive (`PitchPulse`).

## Monorepo Workspaces
- `packages/auction-engine` (`@auction/engine`): Pure TypeScript domain rules engine, tiered increment resolver, Max Safe Bid & purse calculator, deterministic queue builder, and currency formatter.
- `apps/web` (`@auction/web`): Next.js 15 App Router web application (Admin/Org Dashboard, Auction Setup, Live Auctioneer Cockpit, Mobile Team Rep Portal `/rep`, Fullscreen Public LED Display `/live/[sessionId]`, and `/api/v1/*` contracts).
- `supabase/migrations`: Ordered PostgreSQL migrations (`001`–`004`) implementing the 22-table relational schema, multi-tenant RLS policies, atomic `SECURITY DEFINER` RPCs, Storage buckets, and Realtime publications.

## Concurrency & Transaction Safety
All live auction state mutations (`rpc_place_bid`, `rpc_finalize_player_sale`, `rpc_activate_next_player`, `rpc_toggle_session_pause`, `rpc_undo_last_bid`, `rpc_reverse_player_sale`, `rpc_retain_player`) run inside PostgreSQL transactions using `SELECT ... FOR UPDATE` row-level locks on `auction_sessions` and `teams`, idempotency keys on `bids`, and server-authoritative `timer_expires_at` UTC timestamps.
