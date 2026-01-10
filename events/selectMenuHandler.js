const { Events } = require('discord.js');
const TeamMatchQueueComponents = require('../handlers/teamMatchQueue');
const { fetchQueueState } = require('../handlers/teamMatchQueue');

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    if (!interaction.isStringSelectMenu()) return;
    
    // Existing event select handlers
    if (interaction.customId === 'event_select' || interaction.customId === 'payment_event_select') {
      return interaction.update({
        content: 'Event registration is currently disabled.',
        components: []
      });
    }

    // Team queue league selection
    if (interaction.customId.startsWith('team_queue_league_')) {
      const session = await TeamMatchQueueComponents.getActiveSession(interaction.guildId, interaction.channelId);

      if (!session) {
        await interaction.reply({ content: '❌ No active team queue session found.', ephemeral: true });
        return;
      }

      const { slots } = await fetchQueueState(session.id);
      const { teamId } = await TeamMatchQueueComponents.resolveTeamForInteraction(interaction);
      const slot = slots.find((s) => s.team_id === teamId);

      if (!slot) {
        await interaction.reply({ content: '❌ Your team is not in the queue.', ephemeral: true });
        return;
      }

      const result = await TeamMatchQueueComponents.handleLeagueSelect(interaction, slot);
      if (result) {
        const channel = interaction.channel;
        if (channel && channel.isTextBased()) {
          await TeamMatchQueueComponents.updateQueueMessage(channel, session, result.focusTeamId);
        }
      }
      return;
    }

    // Team player selection
    if (interaction.customId.startsWith('team_player_select_')) {
      const session = await TeamMatchQueueComponents.getActiveSession(interaction.guildId, interaction.channelId);

      if (!session) {
        await interaction.reply({ content: '❌ No active team queue session found.', ephemeral: true });
        return;
      }

      const { slots } = await fetchQueueState(session.id);
      const { teamId } = await TeamMatchQueueComponents.resolveTeamForInteraction(interaction);
      const slot = slots.find((s) => s.team_id === teamId);

      if (!slot) {
        await interaction.reply({ content: '❌ Your team is not in the queue.', ephemeral: true });
        return;
      }

      const result = await TeamMatchQueueComponents.handlePlayerSelection(interaction, slot);
      if (result) {
        const channel = interaction.channel;
        if (channel && channel.isTextBased()) {
          await TeamMatchQueueComponents.updateQueueMessage(channel, session, result.focusTeamId);
        }
      }
      return;
    }
  },
};
