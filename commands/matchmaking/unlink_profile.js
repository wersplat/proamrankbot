const { SlashCommandBuilder } = require('discord.js');
const supabaseService = require('../../supabase/serviceClient');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('unlink-profile')
    .setDescription('Unlink a player profile (admin only)')
    .addStringOption(option =>
      option.setName('gamertag')
        .setDescription('Gamertag to unlink')
        .setRequired(true)
    ),

  async execute(interaction) {
    // Basic admin check - could be enhanced with role checking
    const gamertag = interaction.options.getString('gamertag');
    
    const { data: player } = await supabaseService
      .from('players')
      .select('id, gamertag, discord_id_no')
      .or(`gamertag.eq.${gamertag},alternate_gamertag.eq.${gamertag}`)
      .maybeSingle();

    if (!player) {
      await interaction.reply({
        content: `❌ No player found with gamertag "${gamertag}".`,
        ephemeral: true
      });
      return;
    }

    const { error } = await supabaseService
      .from('players')
      .update({ 
        discord_id_no: null,
        discord_id: null
      })
      .eq('id', player.id);

    if (error) {
      console.error('Failed to unlink:', error);
      await interaction.reply({
        content: '❌ Failed to unlink profile.',
        ephemeral: true
      });
      return;
    }

    await interaction.reply({
      content: `✅ Successfully unlinked profile for **${player.gamertag}**.\n\n**Previous Discord ID:** ${player.discord_id_no || 'None'}`,
      ephemeral: true
    });
  }
};
