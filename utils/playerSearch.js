const supabase = require('../supabase/client');
const supabaseService = require('../supabase/serviceClient');

/**
 * Search for a player by gamertag using multiple methods:
 * 1. Current gamertag and alternate_gamertag in players table
 * 2. Historical gamertags in player_handles table
 * 3. PostgreSQL trigram similarity for fuzzy matching
 * 
 * @param {string} searchTag - The gamertag to search for (will be lowercased)
 * @param {Object} options - Search options
 * @param {boolean} options.useFuzzy - Whether to use fuzzy matching (default: true)
 * @param {number} options.fuzzyThreshold - Similarity threshold for fuzzy matching (default: 0.3)
 * @param {number} options.fuzzyLimit - Maximum number of fuzzy results (default: 5)
 * @returns {Promise<{player: Object|null, suggestions: string[], error: Error|null}>}
 */
async function searchPlayer(searchTag, options = {}) {
  const {
    useFuzzy = true,
    fuzzyThreshold = 0.3,
    fuzzyLimit = 5
  } = options;

  const normalizedTag = searchTag.trim().toLowerCase();

  // Step 1: Try exact match on current gamertag and alternate_gamertag
  const { data: exactMatch, error: exactError } = await supabase
    .from('players')
    .select('id, gamertag, alternate_gamertag, discord_id, player_rank_score, player_rp')
    .or(`gamertag.ilike.${normalizedTag},alternate_gamertag.ilike.${normalizedTag}`)
    .maybeSingle();

  if (exactError) {
    return { player: null, suggestions: [], error: exactError };
  }

  if (exactMatch) {
    return { player: exactMatch, suggestions: [], error: null };
  }

  // Step 2: Try historical gamertags in player_handles table
  const { data: historicalMatch, error: historicalError } = await supabase
    .from('player_handles')
    .select(`
      player_id,
      primary_gt,
      alt_gt,
      players!inner (
        id,
        gamertag,
        alternate_gamertag,
        discord_id,
        player_rank_score,
        player_rp
      )
    `)
    .or(`primary_gt.ilike.${normalizedTag},alt_gt.ilike.${normalizedTag}`)
    .order('valid_from', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (historicalError) {
    console.error('Historical search error:', historicalError);
    // Continue to fuzzy matching even if historical search fails
  } else if (historicalMatch && historicalMatch.players) {
    return { 
      player: historicalMatch.players, 
      suggestions: [], 
      error: null 
    };
  }

  // Step 3: Use PostgreSQL trigram similarity for fuzzy matching
  if (useFuzzy) {
    try {
      // Try to use database RPC function for trigram similarity
      const { data: fuzzyResults, error: fuzzyError } = await supabaseService
        .rpc('search_players_fuzzy', {
          search_term: normalizedTag,
          similarity_threshold: fuzzyThreshold,
          result_limit: fuzzyLimit
        });

      if (!fuzzyError && fuzzyResults && fuzzyResults.length > 0) {
        // Return suggestions for user to choose from
        const suggestions = fuzzyResults
          .map(r => r.gamertag || r.alternate_gamertag)
          .filter(Boolean)
          .filter((v, i, a) => a.indexOf(v) === i); // Remove duplicates
        return { player: null, suggestions, error: null };
      }

      // If RPC doesn't exist or fails, use improved fallback
      console.warn('Database fuzzy RPC not available, using improved fallback');
      return await fallbackFuzzySearch(normalizedTag, fuzzyLimit);
    } catch (err) {
      console.error('Fuzzy search error:', err);
      return await fallbackFuzzySearch(normalizedTag, fuzzyLimit);
    }
  }

  return { player: null, suggestions: [], error: null };
}

/**
 * Improved fallback fuzzy search using client-side matching
 * Includes both current and historical gamertags
 */
async function fallbackFuzzySearch(searchTag, limit = 5) {
  // Get current players
  const { data: allPlayers, error: playersError } = await supabase
    .from('players')
    .select('gamertag, alternate_gamertag')
    .limit(1000);

  // Get historical handles
  const { data: historicalHandles, error: handlesError } = await supabase
    .from('player_handles')
    .select('primary_gt, alt_gt')
    .limit(1000);

  if (playersError) {
    return { player: null, suggestions: [], error: playersError };
  }

  // Combine all gamertags for fuzzy matching
  const allGamertags = [];
  
  if (allPlayers) {
    allPlayers.forEach(p => {
      if (p.gamertag) allGamertags.push({ gamertag: p.gamertag, alternate_gamertag: p.alternate_gamertag });
      if (p.alternate_gamertag) allGamertags.push({ gamertag: p.alternate_gamertag, alternate_gamertag: null });
    });
  }

  if (historicalHandles && !handlesError) {
    historicalHandles.forEach(h => {
      if (h.primary_gt) allGamertags.push({ gamertag: h.primary_gt, alternate_gamertag: h.alt_gt });
      if (h.alt_gt) allGamertags.push({ gamertag: h.alt_gt, alternate_gamertag: null });
    });
  }

  if (allGamertags.length === 0) {
    return { player: null, suggestions: [], error: null };
  }

  const { findSimilarGamertags } = require('./fuzzyMatch');
  const suggestions = findSimilarGamertags(searchTag, allGamertags).slice(0, limit);
  
  return { player: null, suggestions, error: null };
}

/**
 * Check if a Discord user already has a linked profile
 * @param {string} discordId - Discord user ID
 * @returns {Promise<{player: Object|null, error: Error|null}>}
 */
async function checkExistingDiscordLink(discordId) {
  const { data: player, error } = await supabase
    .from('players')
    .select('id, gamertag, discord_id')
    .eq('discord_id', discordId)
    .maybeSingle();

  return { player, error };
}

module.exports = {
  searchPlayer,
  checkExistingDiscordLink
};
