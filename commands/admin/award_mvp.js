const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../../supabase/client');
const { buildConfirmationEmbed } = require('../../utils/embedHelpers');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('award_mvp')
    .setDescription('Admin only: Award MVP to a player in a tournament')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('The user to award MVP to')
        .setRequired(true))
    .addStringOption(option =>
      option.setName('tournament_id')
        .setDescription('The ID of the tournament')
        .setRequired(true))
    .setDefaultMemberPermissions(0), // Only administrators can use this command

  async execute(interaction) {
    // Check if user has admin permissions
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: 'You do not have permission to use this command.', ephemeral: true });
    }
    
    const targetUser = interaction.options.getUser('user');
    const tournamentId = interaction.options.getString('tournament_id');
    
    // Get player data
    const { data: player, error: playerError } = await supabase
      .from('players')
      .select('*')
      .eq('discord_id', targetUser.id)
      .single();
    
    if (playerError && playerError.code !== 'PGRST116') { // PGRST116 means no rows returned
      console.error('Error fetching player:', playerError);
      return interaction.reply({ content: 'Error fetching player data.', ephemeral: true });
    }
    
    if (!player) {
      return interaction.reply({ content: 'That user is not registered in the system.', ephemeral: true });
    }
    
    // Check if tournament exists
    const { data: tournament, error: tournamentError } = await supabase
      .from('tournaments')
      .select('*')
      .eq('id', tournamentId)
      .single();
    
    if (tournamentError && tournamentError.code !== 'PGRST116') { // PGRST116 means no rows returned
      console.error('Error fetching tournament:', tournamentError);
      return interaction.reply({ content: 'Error fetching tournament data.', ephemeral: true });
    }
    
    if (!tournament) {
      return interaction.reply({ content: 'No tournament found with that ID.', ephemeral: true });
    }
    
    // Check if player already has MVP award for this tournament
    // Using scope_key to link to tournament (scope_key can be tournament_id)
    const { data: existingAward, error: awardError } = await supabase
      .from('player_awards')
      .select('*')
      .eq('player_id', player.id)
      .eq('scope_key', tournamentId)
      .ilike('title', '%MVP%')
      .maybeSingle();
    
    if (existingAward) {
      return interaction.reply({ content: 'This player already has an MVP award for this tournament.', ephemeral: true });
    }
    
    // Award MVP - using scope_key to link to tournament
    const { data, error } = await supabase
      .from('player_awards')
      .insert([
        {
          player_id: player.id,
          scope_key: tournamentId,
          title: 'MVP',
          tier: 'GOLD',
          awarded_at: new Date().toISOString()
        }
      ]);
    
    if (error) {
      console.error('Error awarding MVP:', error);
      return interaction.reply({ content: 'Error awarding MVP. Please try again.', ephemeral: true });
    }
    
    // Increase player RP as reward
    const currentRp = player.player_rp || 0;
    const { data: updatedPlayer, error: updateError } = await supabase
      .from('players')
      .update({ player_rp: currentRp + 50 })
      .eq('id', player.id)
      .select()
      .single();
    
    if (updateError) {
      console.error('Error updating RP:', updateError);
      // Don't fail the command if RP update fails, just log it
    }
    
    const embed = buildConfirmationEmbed(
      'MVP Awarded Successfully',
      `Successfully awarded MVP to ${targetUser.username} for ${tournament.name}!`,
      [
        { name: 'Player', value: `${player.gamertag}`, inline: true },
        { name: 'Tournament', value: tournament.name, inline: true },
        { name: 'RP Bonus', value: '+50 RP', inline: true },
        { name: 'New RP', value: `${(currentRp + 50).toLocaleString()}`, inline: true }
      ],
      0x2ECC71 // Green for success
    );
    
    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
