const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../supabase/client');
const { buildStatsEmbed } = require('../utils/embedHelpers');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('View detailed player statistics')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('The user whose stats to view (leave blank for your own stats)')),

  async execute(interaction) {
    // If no user is specified, use the command issuer
    const targetUser = interaction.options.getUser('user') || interaction.user;
    const discordId = targetUser.id;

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
      if (targetUser.id === interaction.user.id) {
        return interaction.reply({ content: 'You are not registered in the system. Use /register to sign up!', ephemeral: true });
      } else {
        return interaction.reply({ content: 'That user is not registered in the system.', ephemeral: true });
      }
    }

    // Optimized ranking: Get ordered list and find index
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

    // Get awards count
    const { count: awardsCount, error: awardsError } = await supabase
      .from('player_awards')
      .select('*', { count: 'exact', head: true })
      .eq('player_id', player.id);

    if (awardsError) {
      console.error('Error counting awards:', awardsError);
    }

    // Build and send embed
    const embed = buildStatsEmbed(player, globalRank, totalPlayers, awardsCount, player.teams);
    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
