import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

/**
 * Versioned Future-Compatibility Integration Endpoint for CricketLive.
 * Exposes canonical tournament, team, and auctioned squad rosters without
 * coupling databases or runtime dependencies.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    return NextResponse.json(
      { error: 'Supabase credentials are not configured on this deployment.' },
      { status: 503 }
    );
  }

  const client = createClient(url, key, { auth: { persistSession: false } });

  const { data: tournament, error: tErr } = await client
    .from('auction_tournaments')
    .select('id, org_id, name, slug, city, venue, start_date, end_date, status, cricketlive_tournament_id, external_ref')
    .eq('id', id)
    .maybeSingle();

  if (tErr || !tournament) {
    return NextResponse.json({ error: 'Tournament not found or not publicly accessible.' }, { status: 404 });
  }

  const [{ data: teams }, { data: squads }] = await Promise.all([
    client
      .from('auction_teams')
      .select('id, name, short_code, primary_color, initial_budget, remaining_purse, total_spent, external_ref')
      .eq('tournament_id', id),
    client
      .from('auction_squads')
      .select('team_id, acquired_price, acquisition_type, category_name, is_overseas, player:auction_players(id, full_name, nationality, batting_style, bowling_style, primary_role, is_wicketkeeper, external_ref)')
      .eq('tournament_id', id),
  ]);

  return NextResponse.json({
    contractVersion: '1.0',
    source: 'pitchpulse-auction',
    exportedAt: new Date().toISOString(),
    tournament,
    teams: (teams || []).map((t) => ({
      ...t,
      players: (squads || []).filter((s) => s.team_id === t.id),
    })),
  });
}
