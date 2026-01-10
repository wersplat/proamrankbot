const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../supabase/client');
const { buildRankEmbed } = require('../utils/embedHelpers');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('myrank')
    .setDescription('Check your current RP, global rank, and draft tier'),

  async execute(interaction) {
    const discordId = interaction.user.id;

    // Get player data with team info
    const { data: player, error: playerError } = await supabase
      .from('players')
      .select(`
        *,
        teams:teams!players_current_team_id_fkey(name, logo_url)
      `)
      .eq('discord_id', discordId)
      .single();

    if (playerError && playerError.code !== 'PGRST116') { // PGRST116 means no rows returned
      console.error('Error fetching player:', playerError);
      return interaction.reply({ content: 'Error fetching player data.', ephemeral: true });
    }

    if (!player) {
      return interaction.reply({ content: 'You are not registered in the system. Use /register to sign up!', ephemeral: true });
    }

    // Optimized ranking: Get ordered list and find index
    const rpValue = player.player_rp || 0;
    const { data: allPlayers, error: rankError } = await supabase
      .from('players')
      .select('id, player_rp')
      .order('player_rp', { ascending: false });

    if (rankError) {
      console.error('Error calculating rank:', rankError);
      return interaction.reply({ content: 'Error calculating rank.', ephemeral: true });
    }

    const totalPlayers = allPlayers.length;
    const playerIndex = allPlayers.findIndex(p => p.id === player.id);
    const globalRank = playerIndex >= 0 ? playerIndex + 1 : totalPlayers;

    // Build and send embed
    const embed = buildRankEmbed(player, globalRank, totalPlayers, player.teams);
    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
