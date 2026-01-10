const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const supabase = require('../../supabase/client');
const { handleViewProfile } = require('./link_profile');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('search')
    .setDescription('Search for a player by gamertag')
    .addStringOption(option =>
      option.setName('gamertag')
        .setDescription('Gamertag to search for')
        .setRequired(true)
    ),

  async execute(interaction) {
    const gamertag = interaction.options.getString('gamertag');
    
    const { data: players } = await supabase
      .from('players')
      .select('id, gamertag, alternate_gamertag, player_rank_score, player_rp, rp, position, currentTeamName, current_team_name, discord_id_no')
      .or(`gamertag.ilike.%${gamertag}%,alternate_gamertag.ilike.%${gamertag}%`)
      .limit(10);

    if (!players || players.length === 0) {
      await interaction.reply({
        content: `❌ No players found matching "${gamertag}".`,
        ephemeral: true
      });
      return;
    }

    const embed = createSearchEmbed(players, gamertag);
    const buttons = createProfileButtons(players);
    
    await interaction.reply({ 
      embeds: [embed], 
      components: buttons.length > 0 ? buttons : undefined,
      ephemeral: true
    });
  }
};

function createSearchEmbed(results, query) {
  const embed = new EmbedBuilder()
    .setTitle(`🔍 Search Results for "${query}"`)
    .setColor(0x3b82f6)
    .setDescription(
      results.length > 0
        ? `Found **${results.length}** player${results.length !== 1 ? 's' : ''}:`
        : `No players found matching "${query}"`
    )
    .setTimestamp();

  if (results.length > 0) {
    // Show up to 10 results
    const displayResults = results.slice(0, 10);
    
    displayResults.forEach((player, index) => {
      const fields = [];
      
      if (player.position) {
        fields.push(`**Position:** ${player.position}`);
      }
      
      if (player.currentTeamName || player.current_team_name) {
        fields.push(`**Team:** ${player.currentTeamName || player.current_team_name}`);
      } else {
        fields.push(`**Team:** Free Agent`);
      }
      
      const rankScore = player.player_rank_score;
      if (rankScore !== null && rankScore !== undefined) {
        fields.push(`**Rank Score:** ${rankScore.toFixed(0)}`);
      }
      
      const rp = player.player_rp ?? player.rp;
      if (rp !== null && rp !== undefined) {
        fields.push(`**RP:** ${rp.toFixed(0)}`);
      }
      
      const value = fields.join('\n') || 'No additional info';
      
      embed.addFields({
        name: `${index + 1}. ${player.gamertag}${player.discord_id_no ? ' ✓' : ''}`,
        value,
        inline: true
      });
    });

    if (results.length > 10) {
      embed.setFooter({ text: `Showing first 10 of ${results.length} results` });
    }
  }

  return embed;
}

function createProfileButtons(results) {
  if (results.length === 0) {
    return [];
  }

  const buttons = [];
  
  // Show up to 5 buttons for quick profile viewing
  const displayResults = results.slice(0, 5);
  
  displayResults.forEach((player) => {
    buttons.push(
      new ButtonBuilder()
        .setCustomId(`view_profile_${player.id}`)
        .setLabel(player.gamertag.length > 20 ? player.gamertag.substring(0, 17) + '...' : player.gamertag)
        .setStyle(ButtonStyle.Secondary)
    );
  });

  // Discord allows max 5 buttons per row, so we'll put them all in one row
  return buttons.length > 0 ? [new ActionRowBuilder().addComponents(...buttons)] : [];
}

// Export for use in button handlers
module.exports.handleViewProfile = handleViewProfile;
