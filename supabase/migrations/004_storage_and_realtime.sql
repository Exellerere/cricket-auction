-- Migration 004: Isolated Auction Storage Buckets & Realtime Publication

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('auction-org-logos', 'auction-org-logos', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('auction-tournament-logos', 'auction-tournament-logos', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('auction-team-logos', 'auction-team-logos', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('auction-player-photos', 'auction-player-photos', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('auction-reports', 'auction-reports', FALSE, 10485760, ARRAY['application/pdf', 'text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "auction_media_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id IN ('auction-org-logos', 'auction-tournament-logos', 'auction-team-logos', 'auction-player-photos'));

CREATE POLICY "auction_media_auth_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('auction-org-logos', 'auction-tournament-logos', 'auction-team-logos', 'auction-player-photos', 'auction-reports'));

CREATE POLICY "auction_media_auth_update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id IN ('auction-org-logos', 'auction-tournament-logos', 'auction-team-logos', 'auction-player-photos', 'auction-reports'));

CREATE POLICY "auction_media_auth_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id IN ('auction-org-logos', 'auction-tournament-logos', 'auction-team-logos', 'auction-player-photos', 'auction-reports'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_sessions;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_bids;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_sales;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_teams;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_squads;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_player_queue;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_events;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_notifications;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
