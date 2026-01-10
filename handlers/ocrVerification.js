const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require('discord.js');
const supabase = require('../supabase/serviceClient');

const OCRVerificationComponents = {
  async createVerificationEmbed(reportId) {
    const { data: report } = await supabase
      .from('match_reports')
      .select('*, match_snapshots!inner(thread_id, guild_id)')
      .eq('id', reportId)
      .maybeSingle();

    if (!report || !report.ocr_payload) {
      return null;
    }

    const ocrData = report.ocr_payload;

    return new EmbedBuilder()
      .setTitle('📊 OCR Results - Please Verify')
      .setDescription('Review the extracted match data. If corrections are needed, click "Request Verification".')
      .setColor(0xffa500)
      .addFields(
        {
          name: '👥 Players',
          value: ocrData.players?.map((p) => `**${p.name}:** ${p.points}P ${p.rebounds}R ${p.assists}A`).join('\n') || 'No data',
          inline: false
        },
        {
          name: '📊 Team Stats',
          value: `**Score:** ${ocrData.teamScore || 'N/A'}\n**Opponent Score:** ${ocrData.opponentScore || 'N/A'}`,
          inline: true
        }
      )
      .setFooter({ text: 'Pro-Am Rank Bot' })
      .setTimestamp();
  },

  createVerificationButtons(reportId) {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`verify_accept_${reportId}`)
          .setLabel('Looks Good')
          .setStyle(ButtonStyle.Success)
          .setEmoji('✅'),
        new ButtonBuilder()
          .setCustomId(`verify_dispute_${reportId}`)
          .setLabel('Request Verification')
          .setStyle(ButtonStyle.Danger)
          .setEmoji('⚠️')
      )
    ];
  },

  createDisputeModal(reportId) {
    return new ModalBuilder()
      .setCustomId(`dispute_modal_${reportId}`)
      .setTitle('Request Human Verification')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('dispute_reason')
            .setLabel('What needs to be corrected?')
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder('Describe the issue with the extracted data...')
            .setRequired(true)
            .setMaxLength(500)
        )
      );
  },

  async handleVerifyAccept(interaction, reportId) {
    const { error } = await supabase
      .from('match_reports')
      .update({
        verified: true,
        verified_by: interaction.user.id,
        verified_at: new Date().toISOString(),
        status: 'verified'
      })
      .eq('id', reportId);

    if (error) {
      console.error('Failed to verify report:', error);
      await interaction.reply({
        content: '❌ Failed to verify report.',
        ephemeral: true
      });
      return;
    }

    await interaction.reply({
      content: '✅ Report verified! Player ratings will be updated.',
      ephemeral: true
    });

    await this.triggerRatingUpdate(reportId);
  },

  async handleDisputeModal(interaction, reportId) {
    const disputeReason = interaction.fields.getTextInputValue('dispute_reason');

    if (!disputeReason || disputeReason.trim().length === 0) {
      await interaction.reply({
        content: '❌ Please provide a reason for verification.',
        ephemeral: true
      });
      return;
    }

    const { error } = await supabase
      .from('match_reports')
      .update({
        needs_human_review: true,
        dispute_reason: disputeReason,
        status: 'disputed'
      })
      .eq('id', reportId);

    if (error) {
      console.error('Failed to dispute report:', error);
      await interaction.reply({
        content: '❌ Failed to submit dispute.',
        ephemeral: true
      });
      return;
    }

    await interaction.reply({
      content: '✅ Dispute submitted. An admin will review shortly.',
      ephemeral: true
    });
  },

  async triggerRatingUpdate(reportId) {
    const { data: report } = await supabase
      .from('match_reports')
      .select('match_id, ocr_payload')
      .eq('id', reportId)
      .maybeSingle();

    if (!report || !report.match_id) {
      return;
    }

    console.log('Rating update triggered for match:', report.match_id);
  }
};

module.exports = OCRVerificationComponents;
