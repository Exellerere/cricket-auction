import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase';

export async function GET() {
  return NextResponse.json({
    service: 'cricket-auction-platform',
    status: 'ok',
    supabaseConfigured: isSupabaseConfigured,
    apiVersion: 'v1',
    timestamp: new Date().toISOString(),
  });
}
