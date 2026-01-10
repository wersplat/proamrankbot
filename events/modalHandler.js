const { Events } = require('discord.js');
const { handleModalSubmit } = require('../commands/matchmaking/link_profile');
const MatchReportingComponents = require('../handlers/matchReporting');
const OCRVerificationComponents = require('../handlers/ocrVerification');
const TeamMatchQueueComponents = require('../handlers/teamMatchQueue');
const { fetchQueueState } = require('../handlers/teamMatchQueue');

function isGuildTextChannel(channel) {
  return Boolean(channel && channel.type !== 1);
}

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    if (!interaction.isModalSubmit()) return;

    // Link profile modal
    if (interaction.customId === 'link_profile_submit') {
      await handleModalSubmit(interaction);
      return;
    }

    // Score submission modals
    if (interaction.customId.startsWith('score_modal_team_a_')) {
      const snapshotId = interaction.customId.replace('score_modal_team_a_', '');
      await MatchReportingComponents.handleScoreModal(interaction, 'team_a', snapshotId);
      return;
    }

    if (interaction.customId.startsWith('score_modal_team_b_')) {
      const snapshotId = interaction.customId.replace('score_modal_team_b_', '');
      await MatchReportingComponents.handleScoreModal(interaction, 'team_b', snapshotId);
      return;
    }

    // Dispute modal
    if (interaction.customId.startsWith('dispute_modal_')) {
      const reportId = interaction.customId.replace('dispute_modal_', '');
      await OCRVerificationComponents.handleDisputeModal(interaction, reportId);
      return;
    }

    // Team lineup modal
    if (interaction.customId.startsWith('team_lineup_modal_')) {
      const slotId = interaction.customId.replace('team_lineup_modal_', '');
      const session = await TeamMatchQueueComponents.getActiveSession(interaction.guildId, interaction.channelId);

      if (!session) {
        await interaction.reply({ content: '❌ No active team queue session found.', ephemeral: true });
        return;
      }

      const { slots } = await fetchQueueState(session.id);
      const slot = slots.find((s) => s.id === slotId);

      if (!slot) {
        await interaction.reply({ content: '❌ Team queue slot not found.', ephemeral: true });
        return;
      }

      const result = await TeamMatchQueueComponents.handleLineupSubmit(interaction, slot);
      if (result) {
        const channel = interaction.channel;
        if (channel && channel.isTextBased()) {
          await TeamMatchQueueComponents.updateQueueMessage(channel, session, result.focusTeamId);
        }
      }
      return;
    }
  }
};
