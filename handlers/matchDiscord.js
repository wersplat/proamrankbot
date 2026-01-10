const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder
} = require('discord.js');
const supabase = require('../supabase/serviceClient');
const { processMatchmaking } = require('../utils/matchmaking');

const MatchDiscordComponents = {
  async createMatchSetup(guildId, channelId, sessionId) {
    const result = await processMatchmaking(sessionId);

    if (!result) {
      return null;
    }

    const { matchSnapshot, teamA, teamB, teamAStrength, teamBStrength } = result;

    const guild = await this.getGuild(guildId);
    if (!guild) return null;

    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) {
      return null;
    }

    const category = await guild.channels.create({
      name: `Match ${matchSnapshot.match_code}`,
      type: ChannelType.GuildCategory
    });

    const vcA = await guild.channels.create({
      name: `Team A Lobby`,
      type: ChannelType.GuildVoice,
      parent: category.id
    });

    const vcB = await guild.channels.create({
      name: `Team B Lobby`,
      type: ChannelType.GuildVoice,
      parent: category.id
    });

    const thread = await channel.threads.create({
      name: `Match ${matchSnapshot.match_code}`,
      autoArchiveDuration: 60
    });

    await supabase
      .from('match_snapshots')
      .update({
        vc_channel_id: vcA.id,
        vc_channel_b_id: vcB.id,
        thread_id: thread.id
      })
      .eq('id', matchSnapshot.id);

    const embed = this.createMatchEmbed(matchSnapshot.match_code, teamA, teamB, teamAStrength, teamBStrength);
    const buttons = this.createMatchButtons(matchSnapshot.id);

    await thread.send({ embeds: [embed], components: buttons });

    await vcA.send({ content: `**Match Code:** \`${matchSnapshot.match_code}\`` }).catch(() => {});
    await vcB.send({ content: `**Match Code:** \`${matchSnapshot.match_code}\`` }).catch(() => {});

    return {
      matchSnapshot,
      vcA,
      vcB,
      thread
    };
  },

  async createTeamMatchSetup(guildId, channelId, launchData) {
    const guild = await this.getGuild(guildId);
    if (!guild) return null;

    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) {
      return null;
    }

    const category = await guild.channels.create({
      name: `Match ${launchData.snapshot.match_code}`,
      type: ChannelType.GuildCategory
    });

    const vcA = await guild.channels.create({
      name: `${launchData.teamA.name} Lobby`,
      type: ChannelType.GuildVoice,
      parent: category.id
    });

    const vcB = await guild.channels.create({
      name: `${launchData.teamB.name} Lobby`,
      type: ChannelType.GuildVoice,
      parent: category.id
    });

    const thread = await channel.threads.create({
      name: `Match ${launchData.snapshot.match_code}`,
      autoArchiveDuration: 60
    });

    await supabase
      .from('match_snapshots')
      .update({
        vc_channel_id: vcA.id,
        vc_channel_b_id: vcB.id,
        thread_id: thread.id
      })
      .eq('id', launchData.snapshot.id);

    const embed = new EmbedBuilder()
      .setTitle(`🎮 Match ${launchData.snapshot.match_code}`)
      .setDescription('Both teams must ready up to start the match.')
      .setColor(0x5865f2)
      .addFields(
        {
          name: `👥 ${launchData.teamA.name}`,
          value: launchData.teamA.starters.length
            ? launchData.teamA.starters.map((player) => `• ${player}`).join('\n')
            : 'No starters listed',
          inline: true
        },
        {
          name: `👥 ${launchData.teamB.name}`,
          value: launchData.teamB.starters.length
            ? launchData.teamB.starters.map((player) => `• ${player}`).join('\n')
            : 'No starters listed',
          inline: true
        },
        {
          name: '🛋 Bench',
          value: `**${launchData.teamA.name}:** ${launchData.teamA.bench.length ? launchData.teamA.bench.join(', ') : 'None'}
**${launchData.teamB.name}:** ${launchData.teamB.bench.length ? launchData.teamB.bench.join(', ') : 'None'}`,
          inline: false
        }
      )
      .setFooter({ text: 'Pro-Am Rank Bot' })
      .setTimestamp();

    const buttons = this.createMatchButtons(launchData.snapshot.id);

    await thread.send({ embeds: [embed], components: buttons });

    await vcA.send({ content: `**Match Code:** \`${launchData.snapshot.match_code}\`` }).catch(() => {});
    await vcB.send({ content: `**Match Code:** \`${launchData.snapshot.match_code}\`` }).catch(() => {});

    return {
      matchSnapshot: launchData.snapshot,
      vcA,
      vcB,
      thread
    };
  },

  createMatchEmbed(matchCode, teamA, teamB, strengthA, strengthB) {
    return new EmbedBuilder()
      .setTitle(`🎮 Match ${matchCode}`)
      .setDescription('Both teams must ready up to start the match.')
      .setColor(0x5865f2)
      .addFields(
        {
          name: '👥 Team A',
          value: `<@${teamA[0]}>\n<@${teamA[1]}>\n<@${teamA[2]}>\n<@${teamA[3]}>\n<@${teamA[4]}>`,
          inline: true
        },
        {
          name: '👥 Team B',
          value: `<@${teamB[0]}>\n<@${teamB[1]}>\n<@${teamB[2]}>\n<@${teamB[3]}>\n<@${teamB[4]}>`,
          inline: true
        },
        {
          name: '⚖️ Team Strength',
          value: `**Team A:** ${strengthA.toFixed(0)}\n**Team B:** ${strengthB.toFixed(0)}`,
          inline: false
        }
      )
      .setFooter({ text: 'Pro-Am Rank Bot' })
      .setTimestamp();
  },

  createMatchButtons(snapshotId) {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`match_ready_${snapshotId}`)
          .setLabel('Ready Up')
          .setStyle(ButtonStyle.Success)
          .setEmoji('✅'),
        new ButtonBuilder()
          .setCustomId(`match_forfeit_${snapshotId}`)
          .setLabel('Forfeit')
          .setStyle(ButtonStyle.Danger)
          .setEmoji('🏳️'),
        new ButtonBuilder()
          .setCustomId(`match_cancel_${snapshotId}`)
          .setLabel('Cancel Match')
          .setStyle(ButtonStyle.Secondary)
          .setEmoji('❌')
      )
    ];
  },

  async handleReadyUp(interaction, snapshotId) {
    const { data: snapshot } = await supabase
      .from('match_snapshots')
      .select('*')
      .eq('id', snapshotId)
      .maybeSingle();

    if (!snapshot) {
      await interaction.reply({
        content: '❌ Match not found.',
        ephemeral: true
      });
      return;
    }

    const team = snapshot.team_a_captain === interaction.user.id ? 'team_a' : snapshot.team_b_captain === interaction.user.id ? 'team_b' : null;

    if (!team) {
      await interaction.reply({
        content: '❌ Only team captains can ready up.',
        ephemeral: true
      });
      return;
    }

    const updates = {};
    if (team === 'team_a') {
      updates.ready_a = true;
    } else {
      updates.ready_b = true;
    }

    await supabase.from('match_snapshots').update(updates).eq('id', snapshotId);

    const { data: updated } = await supabase
      .from('match_snapshots')
      .select('ready_a, ready_b')
      .eq('id', snapshotId)
      .maybeSingle();

    if (updated?.ready_a && updated?.ready_b) {
      await supabase
        .from('match_snapshots')
        .update({ status: 'in_progress', started_at: new Date().toISOString() })
        .eq('id', snapshotId);

      await interaction.reply({
        content: '✅ Match started! Good luck!',
        ephemeral: true
      });

      const thread = await interaction.guild?.channels.fetch(snapshot.thread_id).catch(() => null);
      if (thread && thread.isThread()) {
        await thread.send('🎮 **Match Started!** Both teams are ready. Use `/submit-score` after the match to report results.');
      }
    } else {
      await interaction.reply({
        content: '✅ Team ready! Waiting for the other team...',
        ephemeral: true
      });
    }
  },

  async getGuild(guildId) {
    // This will be set by the main bot
    if (this.client) {
      return await this.client.guilds.fetch(guildId).catch(() => null);
    }
    return null;
  },

  setClient(client) {
    this.client = client;
  }
};

module.exports = MatchDiscordComponents;
