const { createClient } = require('@supabase/supabase-js');

// Create a service role client for matchmaking operations that require elevated permissions
const supabaseService = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  { auth: { persistSession: false } }
);

module.exports = supabaseService;
