// ─── SUPABASE CONFIG ──────────────────────────────────────────────────────────
// The anon key is safe to commit — RLS policies protect all data.
// Replace these values with your actual Supabase project credentials.

const SUPABASE_URL     = 'https://oqokfhggybakkfqhbfby.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9xb2tmaGdneWJha2tmcWhiZmJ5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIxMTA3MjksImV4cCI6MjA4NzY4NjcyOX0.YP_zFRgsSYamKXK1qo0-m1bLCvRdUH8BLmuy1VKXHkI';

const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession:    true,   // keeps session in localStorage automatically
    autoRefreshToken:  true,
    detectSessionInUrl: true,  // handles magic link token in URL hash on redirect
  },
});
