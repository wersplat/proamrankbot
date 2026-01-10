const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const supabase = require('../supabase/serviceClient');

const POSITIONS = ['Point Guard', 'Shooting Guard', 'Lock', 'Power Forward', 'Center'];

const MatchQueueComponents = {
  createQueueEmbed(sessionId, slots) {
    const teamA = slots.filter((s) => s.assigned_team === 'team_a');
    const teamB = slots.filter((s) => s.assigned_team === 'team_b');
    const waiting = slots.filter((s) => s.status === 'waiting');

    const positionsMap = new Map();
    slots.forEach((slot) => {
      positionsMap.set(slot.position, (positionsMap.get(slot.position) || 0) + 1);
    });

    const positionsText = POSITIONS.map(
      (pos) => `${pos}: ${positionsMap.get(pos) || 0}/2`
    ).join('\n');

    return new EmbedBuilder()
      .setTitle('🎮 Match Queue')
      .setDescription('Join the queue to find a match!')
      .setColor(0x5865f2)
      .addFields(
        {
          name: '👥 Queue Status',
          value: `**Waiting:** ${waiting.length} players\n**Team A:** ${teamA.length}/5\n**Team B:** ${teamB.length}/5`,
          inline: true
        },
        {
          name: '📍 Positions',
          value: positionsText,
          inline: true
        }
      )
      .setFooter({ text: `Session: ${sessionId.slice(0, 8)}` })
      .setTimestamp();
  },

  createQueueButtons() {
    const rows = [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('join_queue_pg')
          .setLabel('Join as PG')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('🏀'),
        new ButtonBuilder()
          .setCustomId('join_queue_sg')
          .setLabel('Join as SG')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('🏀'),
        new ButtonBuilder()
          .setCustomId('join_queue_lock')
          .setLabel('Join as Lock')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('🏀')
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('join_queue_pf')
          .setLabel('Join as PF')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('🏀'),
        new ButtonBuilder()
          .setCustomId('join_queue_c')
          .setLabel('Join as C')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('🏀'),
        new ButtonBuilder()
          .setCustomId('leave_queue')
          .setLabel('Leave Queue')
          .setStyle(ButtonStyle.Danger)
          .setEmoji('❌')
      )
    ];

    return rows;
  },

  async handleJoinQueue(interaction, position) {
    const guildId = interaction.guild?.id;
    const channelId = interaction.channel?.id;

    if (!guildId || !channelId) {
      await interaction.reply({
        content: '❌ This command can only be used in a server.',
        ephemeral: true
      });
      return;
    }

    const { data: session } = await supabase
      .from('match_queue_sessions')
      .select('id')
      .eq('guild_id', guildId)
      .eq('channel_id', channelId)
      .eq('status', 'active')
      .maybeSingle();

    if (!session) {
      await interaction.reply({
        content: '❌ No active queue session found. Please ask an admin to start one.',
        ephemeral: true
      });
      return;
    }

    const { data: player } = await supabase
      .from('players')
      .select('id, player_rank_score')
      .eq('discord_id_no', interaction.user.id)
      .maybeSingle();

    if (!player) {
      await interaction.reply({
        content: '❌ Please link your profile first using `/link-profile`.',
        ephemeral: true
      });
      return;
    }

    const { error } = await supabase.from('match_queue_slots').insert({
      session_id: session.id,
      discord_id: interaction.user.id,
      player_id: player.id,
      position,
      status: 'waiting'
    });

    if (error) {
      console.error('Failed to join queue:', error);
      await interaction.reply({
        content: '❌ Failed to join queue. You may already be in the queue.',
        ephemeral: true
      });
      return;
    }

    await interaction.reply({
      content: `✅ Joined queue as **${position}**!`,
      ephemeral: true
    });
  },

  async handleLeaveQueue(interaction) {
    const guildId = interaction.guild?.id;
    const channelId = interaction.channel?.id;

    if (!guildId || !channelId) {
      await interaction.reply({
        content: '❌ This command can only be used in a server.',
        ephemeral: true
      });
      return;
    }

    const { data: session } = await supabase
      .from('match_queue_sessions')
      .select('id')
      .eq('guild_id', guildId)
      .eq('channel_id', channelId)
      .eq('status', 'active')
      .maybeSingle();

    if (!session) {
      await interaction.reply({
        content: '❌ No active queue session found.',
        ephemeral: true
      });
      return;
    }

    const { error } = await supabase
      .from('match_queue_slots')
      .update({ status: 'left', left_at: new Date().toISOString() })
      .eq('session_id', session.id)
      .eq('discord_id', interaction.user.id)
      .eq('status', 'waiting');

    if (error) {
      console.error('Failed to leave queue:', error);
      await interaction.reply({
        content: '❌ Failed to leave queue.',
        ephemeral: true
      });
      return;
    }

    await interaction.reply({
      content: '✅ Left the queue.',
      ephemeral: true
    });
  }
};

module.exports = MatchQueueComponents;
