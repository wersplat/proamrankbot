const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../supabase/client');
const { EmbedBuilder } = require('discord.js');
const { formatNumber } = require('../utils/embedHelpers');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('top_teams')
    .setDescription('View the top teams globally')
    .addIntegerOption(option =>
      option.setName('limit')
        .setDescription('Number of teams to show (default: 10, max: 25)')
        .setMinValue(1)
        .setMaxValue(25)
        .setRequired(false)),

  async execute(interaction) {
    const limit = interaction.options.getInteger('limit') || 10;

    // Get top teams ordered by RP
    const { data: teams, error } = await supabase
      .from('teams')
      .select('id, name, current_rp, global_rank, leaderboard_tier, logo_url, elo_rating')
      .eq('is_active', true)
      .order('current_rp', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error fetching top teams:', error);
      return interaction.reply({ content: 'Error fetching team data.', ephemeral: true });
    }

    if (!teams || teams.length === 0) {
      return interaction.reply({ content: 'No teams found.', ephemeral: true });
    }

    // Build embed
    const embed = new EmbedBuilder()
      .setTitle('Top Teams — Global Leaderboard')
      .setColor(0x5865F2)
      .setTimestamp(new Date());

    // Build leaderboard entries
    const leaderboardEntries = teams.map((team, index) => {
      const position = index + 1;
      const medal = position === 1 ? '🥇' : position === 2 ? '🥈' : position === 3 ? '🥉' : `${position}.`;
      const rp = team.current_rp || 0;
      const tier = team.leaderboard_tier || 'N/A';
      const elo = team.elo_rating ? team.elo_rating.toFixed(1) : 'N/A';
      return `${medal} **${team.name}** — ${formatNumber(rp)} RP | Tier: ${tier} | ELO: ${elo}`;
    });

    embed.addFields({ 
      name: 'Top Teams', 
      value: leaderboardEntries.join('\n'),
      inline: false 
    });

    embed.setFooter({ text: `Showing top ${teams.length} teams` });

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
