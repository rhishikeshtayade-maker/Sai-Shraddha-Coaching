# Environment Variables & Supabase Setup

## Required Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | Your Supabase Project URL (`https://<project-ref>.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client & Server | Public anonymous/publishable key from Supabase Project Settings > API. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server Only** | Secret service role key. **Never** prefix with `NEXT_PUBLIC_` or import into client components. |
| `NEXT_PUBLIC_APP_URL` | Client & Server | Canonical base URL of the app (e.g. `http://localhost:3000` in dev, `https://yourdomain.com` in prod). |

## Database Setup (Phase 1)

1. Open your Supabase project's **SQL Editor** (or use the Supabase CLI).
2. Run the migration file:
   `supabase/migrations/20261130000001_phase1_core_schema.sql`
3. In **Authentication > URL Configuration**, add:
   - Site URL: `http://localhost:3000` (or your production domain)
   - Redirect URLs: `http://localhost:3000/auth/callback`
4. Verify that Row Level Security (RLS) is enabled on `institutes`, `profiles`, and `audit_logs`.

## Attendance Setup (Phase 3)

Run the attendance migration in the Supabase SQL Editor:
- `supabase/migrations/20261201000012_attendance_and_notifications.sql`
