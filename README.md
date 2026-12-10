# PitchPulse Auction™ — Commercial Cricket Auction Management Platform

Independent multi-organisation cricket auction SaaS built with Next.js 15, React 19, TypeScript, Tailwind CSS, and Supabase (PostgreSQL atomic RPCs, RLS, Realtime, Storage).

## Quick Start
```bash
npm install
npm run test --workspace=@auction/engine
npm run build
```

Configure `apps/web/.env.local` (never commit):
```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```
