const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../../supabase/serviceClient');
const TeamMatchQueueComponents = require('../../handlers/teamMatchQueue');
const { loadLeagueOptions, fetchQueueState } = require('../../handlers/teamMatchQueue');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('team-queue')
    .setDescription('Post the team matchmaking panel'),

  async execute(interaction) {
    const guildId = interaction.guild?.id;
    const channelId = interaction.channel?.id;

    if (!guildId || !channelId || !interaction.channel?.isTextBased()) {
      await interaction.reply({
        content: '❌ This command can only be used in a text channel.',
        ephemeral: true
      });
      return;
    }

    const sessionId = await TeamMatchQueueComponents.getOrCreateSession(guildId, channelId);

    if (!sessionId) {
      await interaction.reply({ content: '❌ Failed to initialize team queue session.', ephemeral: true });
      return;
    }

    const { teamId } = await TeamMatchQueueComponents.resolveTeamForInteraction(interaction);
    const leagueOptions = teamId ? await loadLeagueOptions(teamId) : [];
    const { slots, analyticsMap } = await fetchQueueState(sessionId);
    const embed = await TeamMatchQueueComponents.buildEmbed(sessionId, slots, analyticsMap);
    const components = TeamMatchQueueComponents.buildComponents(sessionId, leagueOptions);

    const reply = await interaction.reply({ embeds: [embed], components, fetchReply: true });

    await supabase
      .from('team_match_queue_sessions')
      .update({ message_id: reply.id })
      .eq('id', sessionId);
  }
};
