import { createClient } from '@supabase/supabase-js'

// Client dengan Service Role Key — melewati RLS Supabase.
// HANYA digunakan di server (API Routes), karena key ini tidak boleh terekspos ke browser.
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    }
  )
}
