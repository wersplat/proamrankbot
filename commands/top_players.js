const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../supabase/client');
const { EmbedBuilder } = require('discord.js');
const { formatNumber, getTierColor } = require('../utils/embedHelpers');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('top_players')
    .setDescription('View the top players globally')
    .addIntegerOption(option =>
      option.setName('limit')
        .setDescription('Number of players to show (default: 10, max: 25)')
        .setMinValue(1)
        .setMaxValue(25)
        .setRequired(false)),

  async execute(interaction) {
    const limit = interaction.options.getInteger('limit') || 10;

    // Get top players ordered by RP
    const { data: players, error } = await supabase
      .from('players')
      .select('id, gamertag, player_rp, position, current_team_id, teams:teams!players_current_team_id_fkey(name, logo_url)')
      .order('player_rp', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error fetching top players:', error);
      return interaction.reply({ content: 'Error fetching player data.', ephemeral: true });
    }

    if (!players || players.length === 0) {
      return interaction.reply({ content: 'No players found.', ephemeral: true });
    }

    // Build embed
    const embed = new EmbedBuilder()
      .setTitle('Top Players — Global Leaderboard')
      .setColor(0x5865F2)
      .setTimestamp(new Date());

    // Build leaderboard entries
    const leaderboardEntries = players.map((player, index) => {
      const position = index + 1;
      const medal = position === 1 ? '🥇' : position === 2 ? '🥈' : position === 3 ? '🥉' : `${position}.`;
      const rp = player.player_rp || 0;
      const teamName = player.teams?.name || 'Free Agent';
      return `${medal} **${player.gamertag}** — ${formatNumber(rp)} RP | ${teamName}`;
    });

    embed.addFields({ 
      name: 'Top Players', 
      value: leaderboardEntries.join('\n'),
      inline: false 
    });

    embed.setFooter({ text: `Showing top ${players.length} players` });

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
