const { Events } = require('discord.js');
const MatchQueueComponents = require('../handlers/matchQueue');
const MatchDiscordComponents = require('../handlers/matchDiscord');
const MatchReportingComponents = require('../handlers/matchReporting');
const OCRVerificationComponents = require('../handlers/ocrVerification');
const TeamMatchQueueComponents = require('../handlers/teamMatchQueue');
const { loadLeagueOptions, fetchQueueState } = require('../handlers/teamMatchQueue');
const { handleViewProfile } = require('../commands/matchmaking/link_profile');
const supabase = require('../supabase/serviceClient');

function isGuildTextChannel(channel) {
  return Boolean(channel && channel.type !== 1); // ChannelType.GuildText = 0, but we check for text-based
}

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    if (!interaction.isButton()) return;

    // Link profile modal button
    if (interaction.customId === 'link_profile_modal') {
      const { ModalBuilder, ActionRowBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
      const modal = new ModalBuilder()
        .setCustomId('link_profile_submit')
        .setTitle('Link Your Profile')
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('gamertag')
              .setLabel('Your Gamertag')
              .setStyle(TextInputStyle.Short)
              .setPlaceholder('Enter your exact gamertag')
              .setRequired(true)
              .setMaxLength(50)
          )
        );
      await interaction.showModal(modal);
      return;
    }

    // View profile button
    if (interaction.customId.startsWith('view_profile_')) {
      const playerId = interaction.customId.replace('view_profile_', '');
      await handleViewProfile(interaction, playerId);
      return;
    }

    // Join queue buttons
    if (interaction.customId.startsWith('join_queue_')) {
      const position = interaction.customId.replace('join_queue_', '').replace('lock', 'Lock').replace('pg', 'Point Guard').replace('sg', 'Shooting Guard').replace('pf', 'Power Forward').replace('c', 'Center');
      await MatchQueueComponents.handleJoinQueue(interaction, position);
      return;
    }

    // Leave queue button
    if (interaction.customId === 'leave_queue') {
      await MatchQueueComponents.handleLeaveQueue(interaction);
      return;
    }

    // Match ready up button
    if (interaction.customId.startsWith('match_ready_')) {
      const snapshotId = interaction.customId.replace('match_ready_', '');
      await MatchDiscordComponents.handleReadyUp(interaction, snapshotId);
      return;
    }

    // Score submission buttons
    if (interaction.customId.startsWith('submit_score_team_a_')) {
      const snapshotId = interaction.customId.replace('submit_score_team_a_', '');
      const modal = MatchReportingComponents.createScoreModal('team_a', snapshotId);
      await interaction.showModal(modal);
      return;
    }

    if (interaction.customId.startsWith('submit_score_team_b_')) {
      const snapshotId = interaction.customId.replace('submit_score_team_b_', '');
      const modal = MatchReportingComponents.createScoreModal('team_b', snapshotId);
      await interaction.showModal(modal);
      return;
    }

    // OCR verification buttons
    if (interaction.customId.startsWith('verify_accept_')) {
      const reportId = interaction.customId.replace('verify_accept_', '');
      await OCRVerificationComponents.handleVerifyAccept(interaction, reportId);
      return;
    }

    if (interaction.customId.startsWith('verify_dispute_')) {
      const reportId = interaction.customId.replace('verify_dispute_', '');
      const modal = OCRVerificationComponents.createDisputeModal(reportId);
      await interaction.showModal(modal);
      return;
    }

    // Team queue buttons
    if (interaction.customId.startsWith('team_queue_join_')) {
      const session = await TeamMatchQueueComponents.getActiveSession(interaction.guildId, interaction.channelId);

      if (!session) {
        await interaction.reply({ content: '❌ No active team queue session found.', ephemeral: true });
        return;
      }

      const result = await TeamMatchQueueComponents.handleJoin(interaction, session);
      if (result) {
        const channel = interaction.channel;
        if (channel && channel.isTextBased()) {
          await TeamMatchQueueComponents.updateQueueMessage(channel, session, result.focusTeamId);
        }
      }
      return;
    }

    if (interaction.customId.startsWith('team_queue_leave_')) {
      const session = await TeamMatchQueueComponents.getActiveSession(interaction.guildId, interaction.channelId);

      if (!session) {
        await interaction.reply({ content: '❌ No active team queue session found.', ephemeral: true });
        return;
      }

      const result = await TeamMatchQueueComponents.handleLeave(interaction, session);
      if (result) {
        const channel = interaction.channel;
        if (channel && channel.isTextBased()) {
          await TeamMatchQueueComponents.updateQueueMessage(channel, session, result.focusTeamId);
        }
      }
      return;
    }

    if (interaction.customId.startsWith('team_queue_lineup_')) {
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

      await TeamMatchQueueComponents.handleLineupModal(interaction, slot);
      return;
    }

    if (interaction.customId.startsWith('team_queue_confirm_')) {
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

      const result = await TeamMatchQueueComponents.handleConfirm(interaction, slot);

      if (result) {
        const channel = interaction.channel;
        if (channel && channel.isTextBased()) {
          await TeamMatchQueueComponents.updateQueueMessage(channel, session, result.focusTeamId);
        }
        const match = await TeamMatchQueueComponents.tryCreateMatch(session.id);

        if (match) {
          await MatchDiscordComponents.createTeamMatchSetup(interaction.guildId, interaction.channelId, match);
        }
      }
      return;
    }
  }
};
