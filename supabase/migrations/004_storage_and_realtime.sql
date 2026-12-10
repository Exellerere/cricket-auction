-- Migration 004: Storage Buckets & Realtime Publication Setup

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('org-logos', 'org-logos', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('tournament-logos', 'tournament-logos', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('team-logos', 'team-logos', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('player-photos', 'player-photos', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read auction media"
  ON storage.objects FOR SELECT
  USING (bucket_id IN ('org-logos', 'tournament-logos', 'team-logos', 'player-photos'));

CREATE POLICY "Authenticated users upload auction media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('org-logos', 'tournament-logos', 'team-logos', 'player-photos'));

CREATE POLICY "Authenticated users update own auction media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id IN ('org-logos', 'tournament-logos', 'team-logos', 'player-photos'));

CREATE POLICY "Authenticated users delete auction media"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id IN ('org-logos', 'tournament-logos', 'team-logos', 'player-photos'));

-- Enable Supabase Realtime on live auction tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_sessions;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bids;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.player_sales;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.teams;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.team_squads;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_player_queue;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_events;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
