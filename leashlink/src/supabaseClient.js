import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    "LeashLink: missing Supabase environment variables. Check that .env.local exists " +
    "with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY set, and that you restarted `npm run dev` after adding it."
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);