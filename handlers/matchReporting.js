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

const MatchReportingComponents = {
  createPostMatchEmbed(matchCode, teamA, teamB) {
    return new EmbedBuilder()
      .setTitle(`📊 Match ${matchCode} - Submit Scores`)
      .setDescription('Both teams must submit their scores and screenshot.')
      .setColor(0xffa500)
      .addFields(
        {
          name: '👥 Team A',
          value: teamA.map((id) => `<@${id}>`).join('\n'),
          inline: true
        },
        {
          name: '👥 Team B',
          value: teamB.map((id) => `<@${id}>`).join('\n'),
          inline: true
        }
      )
      .setFooter({ text: 'Pro-Am Rank Bot' })
      .setTimestamp();
  },

  createReportButtons(snapshotId) {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`submit_score_team_a_${snapshotId}`)
          .setLabel('Team A - Submit Score')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('🏀'),
        new ButtonBuilder()
          .setCustomId(`submit_score_team_b_${snapshotId}`)
          .setLabel('Team B - Submit Score')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('🏀')
      )
    ];
  },

  createScoreModal(teamSide, snapshotId) {
    return new ModalBuilder()
      .setCustomId(`score_modal_${teamSide}_${snapshotId}`)
      .setTitle(`Submit Score - Team ${teamSide === 'team_a' ? 'A' : 'B'}`)
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('team_score')
            .setLabel('Your Team Score')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('e.g., 21')
            .setRequired(true)
            .setMaxLength(3)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('opponent_score')
            .setLabel('Opponent Score')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('e.g., 15')
            .setRequired(true)
            .setMaxLength(3)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('screenshot_url')
            .setLabel('Screenshot URL')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Upload image, then paste URL here')
            .setRequired(true)
        )
      );
  },

  async handleScoreModal(interaction, teamSide, snapshotId) {
    const teamScore = parseInt(interaction.fields.getTextInputValue('team_score'));
    const opponentScore = parseInt(interaction.fields.getTextInputValue('opponent_score'));
    const screenshotUrl = interaction.fields.getTextInputValue('screenshot_url');

    if (isNaN(teamScore) || isNaN(opponentScore)) {
      await interaction.reply({
        content: '❌ Please enter valid numeric scores.',
        ephemeral: true
      });
      return;
    }

    const { data: snapshot } = await supabase
      .from('match_snapshots')
      .select('match_id')
      .eq('id', snapshotId)
      .maybeSingle();

    if (!snapshot || !snapshot.match_id) {
      await interaction.reply({
        content: '❌ Match not found.',
        ephemeral: true
      });
      return;
    }

    const r2ObjectKey = this.extractR2Key(screenshotUrl);

    const { error } = await supabase.from('match_reports').insert({
      match_id: snapshot.match_id,
      snapshot_id: snapshotId,
      team_side: teamSide,
      score: teamScore,
      opponent_score: opponentScore,
      screenshot_url: screenshotUrl,
      r2_object_key: r2ObjectKey,
      submitted_by: interaction.user.id,
      status: 'submitted'
    });

    if (error) {
      console.error('Failed to submit score:', error);
      await interaction.reply({
        content: '❌ Failed to submit score. Please try again.',
        ephemeral: true
      });
      return;
    }

    await interaction.reply({
      content: '✅ Score submitted! Waiting for the other team...',
      ephemeral: true
    });

    const { data: bothReports } = await supabase
      .from('match_reports')
      .select('*')
      .eq('snapshot_id', snapshotId)
      .eq('status', 'submitted');

    if (bothReports && bothReports.length >= 2) {
      await supabase
        .from('match_reports')
        .update({ status: 'processing' })
        .eq('snapshot_id', snapshotId)
        .eq('status', 'submitted');

      const thread = await interaction.guild?.channels.fetch(bothReports[0].snapshot_id).catch(() => null);
      if (thread && thread.isThread()) {
        await thread.send('📸 Both scores submitted! OCR processing will begin shortly...');
      }
    }
  },

  extractR2Key(url) {
    const match = url.match(/https:\/\/pub-[^/]+\.r2\.dev\/(.+)/);
    return match ? match[1] : null;
  }
};

module.exports = MatchReportingComponents;
