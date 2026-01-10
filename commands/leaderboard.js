const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../supabase/client');
const { buildLeaderboardEmbed } = require('../utils/embedHelpers');

// Simple fuzzy matching function using Levenshtein distance
function calculateSimilarity(str1, str2) {
  const s1 = str1.toLowerCase();
  const s2 = str2.toLowerCase();
  
  // Exact match
  if (s1 === s2) return 1.0;
  
  // Contains match
  if (s1.includes(s2) || s2.includes(s1)) return 0.8;
  
  // Simple Levenshtein distance calculation
  const len1 = s1.length;
  const len2 = s2.length;
  
  if (len1 === 0) return len2 === 0 ? 1.0 : 0.0;
  if (len2 === 0) return 0.0;
  
  const matrix = [];
  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  
  const distance = matrix[len1][len2];
  const maxLen = Math.max(len1, len2);
  return 1 - (distance / maxLen);
}

// Find best matching tournament using fuzzy matching
async function findTournamentByName(tournamentName) {
  const { data: tournaments, error } = await supabase
    .from('tournaments')
    .select('*');
  
  if (error) {
    return { tournament: null, error };
  }
  
  if (!tournaments || tournaments.length === 0) {
    return { tournament: null, error: null };
  }
  
  // Calculate similarity scores
  const matches = tournaments.map(tournament => ({
    tournament,
    similarity: calculateSimilarity(tournament.name, tournamentName)
  }));
  
  // Sort by similarity (highest first)
  matches.sort((a, b) => b.similarity - a.similarity);
  
  // Return best match if similarity is above threshold (0.5)
  if (matches[0].similarity >= 0.5) {
    return { tournament: matches[0].tournament, error: null };
  }
  
  return { tournament: null, error: null };
}

// Get friendly name for a player (Discord display name or username, fallback to gamertag)
async function getFriendlyName(interaction, discordId, gamertag) {
  if (!discordId) {
    return gamertag;
  }
  
  try {
    // Try to fetch guild member first (has displayName/nickname)
    if (interaction.guild) {
      const member = await interaction.guild.members.fetch(discordId).catch(() => null);
      if (member) {
        return member.displayName || member.user.username || gamertag;
      }
    }
    
    // Fallback to fetching user directly
    const user = await interaction.client.users.fetch(discordId).catch(() => null);
    if (user) {
      return user.username || gamertag;
    }
  } catch (error) {
    // If fetching fails, fallback to gamertag
    console.error(`Error fetching Discord user ${discordId}:`, error);
  }
  
  return gamertag;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('View the leaderboard for a specific tournament')
    .addStringOption(option =>
      option.setName('tournament')
        .setDescription('Tournament name or ID (fuzzy matching supported)')
        .setRequired(true)),

  async execute(interaction) {
    const tournamentInput = interaction.options.getString('tournament');
    let tournament;

    // Try to parse as ID first (numeric or UUID)
    const isNumericId = /^\d+$/.test(tournamentInput);
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tournamentInput);
    
    if (isNumericId || isUuid) {
      // Try exact ID match first
      const { data: tournamentById, error: tournamentError } = await supabase
        .from('tournaments')
        .select('*')
        .eq('id', tournamentInput)
        .single();

      if (!tournamentError && tournamentById) {
        tournament = tournamentById;
      }
    }

    // If no exact ID match, try fuzzy matching by name
    if (!tournament) {
      const { tournament: matchedTournament, error: matchError } = await findTournamentByName(tournamentInput);
      if (matchError) {
        console.error('Error fetching tournaments for fuzzy matching:', matchError);
        return interaction.reply({ content: 'Error fetching tournament data.', ephemeral: true });
      }
      tournament = matchedTournament;
    }

    if (!tournament) {
      return interaction.reply({ 
        content: `No tournament found matching "${tournamentInput}". Try using the exact tournament name or ID.`, 
        ephemeral: true 
      });
    }

    // Get tournament results ordered by placement (team-based)
    const { data: results, error: resultsError } = await supabase
      .from('tournament_results')
      .select('*')
      .eq('tournament_id', tournament.id)
      .order('final_placement', { ascending: true })
      .limit(10);

    if (resultsError) {
      console.error('Error fetching tournament results:', resultsError);
      return interaction.reply({ content: 'Error fetching tournament results.', ephemeral: true });
    }

    if (results.length === 0) {
      return interaction.reply({ 
        content: `No results available for ${tournament.name} yet.`, 
        ephemeral: true 
      });
    }

    // Build and send embed
    const embed = buildLeaderboardEmbed(tournament, results);
    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
