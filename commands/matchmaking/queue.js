const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../../supabase/serviceClient');
const MatchQueueComponents = require('../../handlers/matchQueue');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('queue')
    .setDescription('Post the match queue panel'),

  async execute(interaction) {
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

    let sessionId = session?.id;

    if (!sessionId) {
      const { data: newSession } = await supabase
        .from('match_queue_sessions')
        .insert({
          guild_id: guildId,
          channel_id: channelId,
          status: 'active'
        })
        .select()
        .maybeSingle();

      sessionId = newSession?.id;
    }

    if (!sessionId) {
      await interaction.reply({
        content: '❌ Failed to create queue session.',
        ephemeral: true
      });
      return;
    }

    const { data: slots } = await supabase
      .from('match_queue_slots')
      .select('*')
      .eq('session_id', sessionId);

    const embed = MatchQueueComponents.createQueueEmbed(sessionId, slots || []);
    const buttons = MatchQueueComponents.createQueueButtons();

    await interaction.reply({ embeds: [embed], components: buttons });
  }
};
