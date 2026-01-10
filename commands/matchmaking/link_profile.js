const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const supabase = require('../../supabase/client');
const supabaseService = require('../../supabase/serviceClient');
const { findSimilarGamertags } = require('../../utils/fuzzyMatch');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('link-profile')
    .setDescription('Link your Discord account to your Pro-Am Rank player profile'),

  async execute(interaction) {
    const embed = createLinkEmbed();
    const button = createLinkButton();
    await interaction.reply({ embeds: [embed], components: [button] });
  }
};

function createLinkEmbed() {
  return new EmbedBuilder()
    .setTitle('🔗 Link Your Pro-Am Profile')
    .setDescription(
      'Connect your Discord account to your Pro-Am Rank player profile to join matches and track your stats.'
    )
    .setColor(0x5865f2)
    .addFields(
      {
        name: '📋 Instructions',
        value: '1. Click "Link Profile" button below\n2. Enter your gamertag\n3. Verify your identity'
      },
      {
        name: '✅ Benefits',
        value: '• Join match queues\n• Track stats and achievements\n• Receive match notifications'
      }
    )
    .setFooter({ text: 'Pro-Am Rank Bot' })
    .setTimestamp();
}

function createLinkButton() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('link_profile_modal')
      .setLabel('Link Profile')
      .setStyle(ButtonStyle.Primary)
      .setEmoji('🔗')
  );
}

async function handleModalSubmit(interaction) {
  const gamertag = interaction.fields.getTextInputValue('gamertag');

  if (!gamertag || gamertag.trim().length === 0) {
    await interaction.reply({
      content: '❌ Please provide a valid gamertag.',
      ephemeral: true
    });
    return;
  }

  const searchTag = gamertag.trim().toLowerCase();

  // First try exact match on gamertag
  let { data: player, error } = await supabase
    .from('players')
    .select('id, gamertag, alternate_gamertag, discord_id_no, player_rank_score, player_rp, rp')
    .eq('gamertag', searchTag)
    .maybeSingle();

  // If not found, try alternate_gamertag
  if (!player && !error) {
    const { data: altPlayer, error: altError } = await supabase
      .from('players')
      .select('id, gamertag, alternate_gamertag, discord_id_no, player_rank_score, player_rp, rp')
      .eq('alternate_gamertag', searchTag)
      .maybeSingle();
    
    player = altPlayer;
    error = altError;
  }

  if (error) {
    console.error('Supabase error:', error);
    await interaction.reply({
      content: '❌ Database error. Please try again later.',
      ephemeral: true
    });
    return;
  }

  if (!player) {
    // Try fuzzy matching - search for similar gamertags
    const { data: allPlayers } = await supabase
      .from('players')
      .select('gamertag, alternate_gamertag')
      .limit(1000);

    if (allPlayers && allPlayers.length > 0) {
      const suggestions = findSimilarGamertags(searchTag, allPlayers);
      
      if (suggestions.length > 0) {
        const suggestionsText = suggestions.map((s, i) => `${i + 1}. ${s}`).join('\n');
        await interaction.reply({
          content: `❌ No exact match found for "${gamertag}".\n\n**Did you mean one of these?**\n${suggestionsText}`,
          ephemeral: true
        });
        return;
      }
    }

    await interaction.reply({
      content: `❌ No player found with gamertag "${gamertag}". Please check your spelling and try again.`,
      ephemeral: true
    });
    return;
  }

  if (player.discord_id_no && player.discord_id_no !== interaction.user.id) {
    console.log(`Link conflict: Player ${player.gamertag} is linked to ${player.discord_id_no}, user tried to link with ${interaction.user.id}`);
    await interaction.reply({
      content: `❌ This profile is already linked to another Discord account.\n\n**Currently linked to:** ${player.discord_id_no}\n**Your Discord ID:** ${interaction.user.id}\n\nIf this is your account, contact an admin to unlink it.`,
      ephemeral: true
    });
    return;
  }

  const discordHandle = interaction.user.username || interaction.user.globalName || interaction.user.tag;
  
  // Use service client for update operations
  const { error: updateError } = await supabaseService
    .from('players')
    .update({ 
      discord_id_no: interaction.user.id,
      discord_id: discordHandle
    })
    .eq('id', player.id);

  if (updateError) {
    console.error('Failed to link profile:', updateError);
    await interaction.reply({
      content: '❌ Failed to link profile. Please try again later.',
      ephemeral: true
    });
    return;
  }

  const rankScore = player.player_rank_score ?? 'N/A';
  const rp = player.player_rp ?? player.rp ?? 'N/A';

  const successEmbed = new EmbedBuilder()
    .setTitle('✅ Profile Linked Successfully!')
    .setDescription(`**Gamertag:** ${player.gamertag}`)
    .setColor(0x00ff00)
    .addFields(
      {
        name: '📊 Current Stats',
        value: `**Rank Score:** ${rankScore}\n**RP:** ${rp}`,
        inline: true
      },
      {
        name: '🎮 What\'s Next?',
        value: 'You can now join match queues and compete!',
        inline: true
      }
    )
    .setFooter({ text: 'Pro-Am Rank Bot' })
    .setTimestamp();

  const viewProfileButton = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`view_profile_${player.id}`)
      .setLabel('View Profile')
      .setStyle(ButtonStyle.Secondary)
      .setEmoji('👤')
  );

  await interaction.reply({
    embeds: [successEmbed],
    components: [viewProfileButton],
    ephemeral: true
  });
}

async function createProfileEmbed(player) {
  return new EmbedBuilder()
    .setTitle(`👤 ${player.gamertag}`)
    .setColor(0x5865f2)
    .addFields(
      {
        name: '📊 Stats',
        value: `**Rank Score:** ${player.player_rank_score ?? player.rank_score ?? 'N/A'}\n**RP:** ${player.player_rp ?? player.rp ?? 'N/A'}`,
        inline: true
      },
      {
        name: '🎯 Position',
        value: player.position ?? 'N/A',
        inline: true
      },
      {
        name: '🏀 Team',
        value: player.currentTeamName ?? player.current_team_name ?? 'Free Agent',
        inline: true
      },
      {
        name: '💬 Discord',
        value: player.discord_id ? `@${player.discord_id}` : 'Not linked',
        inline: false
      }
    )
    .setFooter({ text: 'Pro-Am Rank Bot' })
    .setTimestamp();
}

async function handleViewProfile(interaction, playerId) {
  const { data: player, error } = await supabase
    .from('players')
    .select('id, gamertag, player_rank_score, player_rp, rp, position, currentTeamName, current_team_name')
    .eq('id', playerId)
    .maybeSingle();

  if (error) {
    console.error('Supabase error:', error);
    await interaction.reply({
      content: '❌ Database error. Please try again later.',
      ephemeral: true
    });
    return;
  }

  if (!player) {
    await interaction.reply({
      content: '❌ Profile not found.',
      ephemeral: true
    });
    return;
  }

  const profileEmbed = new EmbedBuilder()
    .setTitle(`👤 ${player.gamertag}`)
    .setColor(0x5865f2)
    .setURL(`https://proamrank.gg/player/${player.id}`)
    .setDescription(`View full profile: [ProAmRank.gg](https://proamrank.gg/player/${player.id})`)
    .addFields(
      {
        name: '📊 Stats',
        value: `**Rank Score:** ${player.player_rank_score ?? 'N/A'}\n**RP:** ${player.player_rp ?? player.rp ?? 'N/A'}`,
        inline: true
      },
      {
        name: '🎯 Position',
        value: player.position ?? 'N/A',
        inline: true
      },
      {
        name: '🏀 Team',
        value: player.currentTeamName ?? player.current_team_name ?? 'Free Agent',
        inline: true
      }
    )
    .setFooter({ text: 'Pro-Am Rank Bot' })
    .setTimestamp();

  await interaction.reply({
    embeds: [profileEmbed],
    ephemeral: true
  });
}

// Export handlers for use in event handlers
module.exports.handleModalSubmit = handleModalSubmit;
module.exports.handleViewProfile = handleViewProfile;
module.exports.createProfileEmbed = createProfileEmbed;
