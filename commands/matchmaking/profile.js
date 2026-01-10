const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../../supabase/client');
const { createProfileEmbed } = require('./link_profile');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Show your linked Pro-Am profile'),

  async execute(interaction) {
    const { data: player } = await supabase
      .from('players')
      .select('id, gamertag, alternate_gamertag, discord_id_no, discord_id, player_rank_score, player_rp, rp, position, currentTeamName, current_team_name')
      .eq('discord_id_no', interaction.user.id)
      .maybeSingle();

    if (!player) {
      await interaction.reply({
        content: `❌ No profile linked.\n\n**Your Discord ID:** ${interaction.user.id}\n\nUse \`/link-profile\` to link your Discord account to a player profile.`,
        ephemeral: true
      });
      return;
    }

    const embed = await createProfileEmbed(player);
    await interaction.reply({ embeds: [embed], ephemeral: true });
  }
};
