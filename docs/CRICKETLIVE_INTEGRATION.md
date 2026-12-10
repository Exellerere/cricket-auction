# Future CricketLive Integration Strategy

## Current Independence
- Separate GitHub repository (`Exellerere/cricket-auction`)
- Separate Supabase database, auth, and storage
- Separate Vercel project and environment variables
- Zero cross-runtime or shared-database dependencies

## Integration-Ready Design
1. **Shared Domain Semantics**: `batting_style` (`right` | `left`), `bowling_style` (`fast`, `fast_medium`, `medium`, `off_break`, `leg_break`, `orthodox`, `chinaman`), and player roles map cleanly to CricketLive's `@cricket/scoring-engine` (`SquadPlayer` and `TeamSquadConfig`).
2. **Mapping Keys**: `organisations.external_ref`, `tournaments.external_ref`, `teams.external_ref`, and `players.external_ref` support 1-to-1 linking without altering primary UUIDs.
3. **Versioned Sync Contract**: When ready to unify, CricketLive can pull completed auction squads via `GET /api/v1/integration/tournaments/:id` or webhook-driven edge sync using signed service tokens, mapping `team_squads` directly into CricketLive's `TeamSquadConfig.players`.
