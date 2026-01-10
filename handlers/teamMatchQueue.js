const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle
} = require('discord.js');
const supabase = require('../supabase/serviceClient');

const TEAM_READY_THRESHOLD = 2;

const formatNumber = (value, fallback = 'N/A') =>
  typeof value === 'number' ? value.toFixed(0) : fallback;

const formatPercentage = (value) =>
  typeof value === 'number' ? `${value.toFixed(1)}%` : 'N/A';

function buildTeamMetrics(analytics) {
  if (!analytics) {
    return 'No analytics available for this team.';
  }

  return [
    `• Record: ${analytics.wins ?? 0}-${analytics.losses ?? 0} (${formatPercentage(analytics.win_percentage)})`,
    `• ELO: ${formatNumber(analytics.elo_rating)}`,
    `• RP: ${formatNumber(analytics.current_rp)}`,
    `• Avg Pts: ${formatNumber(analytics.avg_points_scored)}`,
    `• Avg Allowed: ${formatNumber(analytics.avg_points_allowed)}`
  ].join('\n');
}

function buildRosterSummary(roster) {
  if (!roster || roster.length === 0) {
    return 'No roster players found for this selection.';
  }

  return roster
    .map((player) => {
      const tag = (player.gamertag) 
        ? player.gamertag 
        : (player.player_name) 
          ? player.player_name 
          : player.player_id ?? 'Unknown';
      
      const position = (player.position) 
        ? ` (${player.position})` 
        : (player.player_position) 
          ? ` (${player.player_position})` 
          : '';
      
      const captain = player.is_captain ? ' ⭐' : '';
      return `• ${tag}${position}${captain}`;
    })
    .join('\n');
}

async function resolveLinkedTeam(discordId) {
  const { data: player, error } = await supabase
    .from('players')
    .select('id, current_team_id')
    .eq('discord_id_no', discordId)
    .maybeSingle();

  if (error) {
    console.error('Failed to resolve player from Discord ID', error);
    return { teamId: null, playerId: null };
  }

  return { teamId: player?.current_team_id ?? null, playerId: player?.id ?? null };
}

async function loadLeagueOptions(teamId) {
  const { data: rosterRows, error } = await supabase
    .from('league_season_team_rosters')
    .select('league_id, league_name, season_id')
    .eq('team_id', teamId)
    .order('joined_at', { ascending: false })
    .limit(100);

  if (error) {
    console.error('Failed to load league options', error);
    return [];
  }

  const uniqueSeasons = [];
  const seasonToRoster = new Map();

  (rosterRows ?? []).forEach((row) => {
    if (!row.season_id) {
      return;
    }

    if (!seasonToRoster.has(row.season_id)) {
      seasonToRoster.set(row.season_id, row);
      uniqueSeasons.push(row.season_id);
    }
  });

  if (uniqueSeasons.length === 0) {
    return [];
  }

  const { data: seasons, error: seasonsError } = await supabase
    .from('league_seasons')
    .select('id, league_id, league_name, season_number')
    .in('id', uniqueSeasons)
    .order('season_number', { ascending: false });

  if (seasonsError) {
    console.error('Failed to load league season metadata', seasonsError);
  }

  const seasonMap = new Map();
  (seasons ?? []).forEach((season) => {
    seasonMap.set(season.id, season);
  });

  const options = uniqueSeasons
    .map((seasonId) => {
      const season = seasonMap.get(seasonId);
      const roster = seasonToRoster.get(seasonId);

      if (!season && !roster) {
        return null;
      }

      return {
        league_id: season?.league_id ?? roster?.league_id ?? 'unknown',
        league_name: season?.league_name ?? roster?.league_name ?? 'Unknown League',
        season_number: season?.season_number ?? 0,
        season_id: season?.id ?? seasonId
      };
    })
    .filter((option) => Boolean(option))
    .sort((a, b) => b.season_number - a.season_number)
    .slice(0, 20);

  return options;
}

async function loadRoster(slot) {
  if (slot.roster_source === 'current' || !slot.selected_league_id || !slot.selected_season_id) {
    const { data, error } = await supabase
      .from('team_roster_current')
      .select('player_id, gamertag, position, is_captain')
      .eq('team_id', slot.team_id);

    if (error) {
      console.error('Failed to load current roster', error);
      return [];
    }

    return data ?? [];
  }

  const { data, error } = await supabase
    .from('league_season_team_rosters')
    .select('player_id, player_name, player_position, is_captain')
    .eq('team_id', slot.team_id)
    .eq('league_id', slot.selected_league_id)
    .eq('season_id', slot.selected_season_id);

  if (error) {
    console.error('Failed to load league roster', error);
    return [];
  }

  return data ?? [];
}

async function fetchQueueState(sessionId) {
  const { data: slots, error } = await supabase
    .from('team_match_queue_slots')
    .select('*')
    .eq('session_id', sessionId)
    .neq('status', 'left');

  if (error) {
    console.error('Failed to fetch team queue slots', error);
    return { slots: [], analyticsMap: new Map() };
  }

  const teamIds = Array.from(new Set((slots ?? []).map((slot) => slot.team_id)));

  if (teamIds.length === 0) {
    return { slots: slots ?? [], analyticsMap: new Map() };
  }

  const { data: analytics, error: analyticsError } = await supabase
    .from('team_analytics_mart')
    .select('*')
    .in('team_id', teamIds);

  if (analyticsError) {
    console.error('Failed to fetch team analytics', analyticsError);
    return { slots: slots ?? [], analyticsMap: new Map() };
  }

  const analyticsMap = new Map();
  (analytics ?? []).forEach((row) => {
    if (row.team_id) {
      analyticsMap.set(row.team_id, row);
    }
  });

  return { slots: slots ?? [], analyticsMap };
}

async function ensureDefaultLineup(slot) {
  const { data: existing } = await supabase
    .from('team_match_queue_lineup_players')
    .select('player_id')
    .eq('slot_id', slot.id);

  if ((existing ?? []).length >= 5) {
    return;
  }

  const roster = await loadRoster(slot);
  const available = roster.filter((player) => player.player_id);

  if (available.length < 5) {
    throw new Error('Not enough rostered players to auto-fill lineup.');
  }

  const starters = available.slice(0, 5);

  await supabase
    .from('team_match_queue_lineup_players')
    .delete()
    .eq('slot_id', slot.id);

  const entries = starters.map((player) => ({
    slot_id: slot.id,
    player_id: player.player_id,
    position: (player.position) 
      ? player.position 
      : (player.player_position) 
        ? player.player_position 
        : null,
    source: slot.roster_source ?? 'current',
    added_by: 'auto'
  }));

  const { error } = await supabase
    .from('team_match_queue_lineup_players')
    .insert(entries);

  if (error) {
    console.error('Failed to auto populate lineup', error);
    throw new Error('Failed to auto populate lineup.');
  }
}

async function lineupPlayersForSlot(slotId) {
  const { data, error } = await supabase
    .from('team_match_queue_lineup_players')
    .select('player_id, added_at')
    .eq('slot_id', slotId)
    .order('added_at', { ascending: true });

  if (error) {
    console.error('Failed to load queued lineup players', error);
    return [];
  }

  return data ?? [];
}

// Cache for league season names to avoid repeated database calls
const leagueSeasonCache = new Map();

async function getLeagueSeasonName(leagueId, seasonId) {
  const cacheKey = `${leagueId}::${seasonId}`;
  
  if (leagueSeasonCache.has(cacheKey)) {
    return leagueSeasonCache.get(cacheKey);
  }

  const { data, error } = await supabase
    .from('league_seasons')
    .select('league_name, season_number')
    .eq('league_id', leagueId)
    .eq('id', seasonId)
    .maybeSingle();

  if (error || !data) {
    console.error('Failed to fetch league season name', error);
    const fallback = `${leagueId.slice(0, 8)}`;
    leagueSeasonCache.set(cacheKey, fallback);
    return fallback;
  }

  const friendlyName = `${data.league_name} • Season ${data.season_number}`;
  leagueSeasonCache.set(cacheKey, friendlyName);
  return friendlyName;
}

async function resolveLineupSummary(players) {
  if (players.length === 0) {
    return { starters: [], bench: [] };
  }

  const playerIds = players.map((p) => p.player_id).filter((id) => Boolean(id));

  if (playerIds.length === 0) {
    return { starters: [], bench: [] };
  }

  const { data: rosterPlayers, error } = await supabase
    .from('players')
    .select('id, gamertag')
    .in('id', playerIds);

  if (error) {
    console.error('Failed to resolve lineup player gamertags', error);
    return { starters: [], bench: [] };
  }

  const labelMap = new Map();
  (rosterPlayers ?? []).forEach((player) => {
    labelMap.set(player.id, player.gamertag ?? player.id);
  });

  const starters = players.slice(0, 5).map((p) => labelMap.get(p.player_id) ?? p.player_id ?? 'Unknown');
  const bench = players.slice(5).map((p) => labelMap.get(p.player_id) ?? p.player_id ?? 'Unknown');

  return { starters, bench };
}

async function persistMatchLineup(snapshotId, slot) {
  await ensureDefaultLineup(slot);

  const lineupPlayers = await lineupPlayersForSlot(slot.id);

  const summary = await resolveLineupSummary(lineupPlayers);

  const { data: lineup, error } = await supabase
    .from('match_team_lineups')
    .insert({
      snapshot_id: snapshotId,
      team_id: slot.team_id,
      roster_source: slot.roster_source ?? 'current',
      league_id: slot.selected_league_id,
      season_id: slot.selected_season_id
    })
    .select('id')
    .maybeSingle();

  if (error || !lineup) {
    console.error('Failed to insert match team lineup', error);
    return summary;
  }

  const entries = lineupPlayers.map((player, index) => ({
    lineup_id: lineup.id,
    player_id: player.player_id,
    position: null,
    jersey_number: null,
    is_starter: index < 5
  }));

  const { error: insertError } = await supabase
    .from('match_team_lineup_players')
    .insert(entries);

  if (insertError) {
    console.error('Failed to insert match lineup players', insertError);
  }

  return summary;
}

const TeamMatchQueueComponents = {
  async getOrCreateSession(guildId, channelId) {
    const { data: existing, error } = await supabase
      .from('team_match_queue_sessions')
      .select('id')
      .eq('guild_id', guildId)
      .eq('channel_id', channelId)
      .eq('status', 'active')
      .maybeSingle();

    if (error) {
      console.error('Failed to load existing team queue session', error);
      return null;
    }

    if (existing) {
      return existing.id;
    }

    const { data: created, error: createError } = await supabase
      .from('team_match_queue_sessions')
      .insert({ guild_id: guildId, channel_id: channelId, status: 'active' })
      .select('id')
      .maybeSingle();

    if (createError || !created) {
      console.error('Failed to create team queue session', createError);
      return null;
    }

    return created.id;
  },

  async getActiveSession(guildId, channelId) {
    const { data, error } = await supabase
      .from('team_match_queue_sessions')
      .select('*')
      .eq('guild_id', guildId)
      .eq('channel_id', channelId)
      .eq('status', 'active')
      .maybeSingle();

    if (error) {
      console.error('Failed to fetch active team queue session', error);
      return null;
    }

    return data ?? null;
  },

  async renderQueue(sessionId, focusTeamId) {
    const { slots, analyticsMap } = await fetchQueueState(sessionId);
    const leagueOptions = focusTeamId ? await loadLeagueOptions(focusTeamId) : [];

    return {
      embed: await this.buildEmbed(sessionId, slots, analyticsMap),
      components: this.buildComponents(sessionId, leagueOptions)
    };
  },

  async updateQueueMessage(channel, session, focusTeamId) {
    if (!channel || !session.message_id) {
      return;
    }

    const message = await channel.messages.fetch(session.message_id).catch(() => null);

    if (!message) {
      await supabase
        .from('team_match_queue_sessions')
        .update({ message_id: null })
        .eq('id', session.id);
      return;
    }

    const { embed, components } = await this.renderQueue(session.id, focusTeamId);
    await message.edit({ embeds: [embed], components });
  },

  async resolveTeamForInteraction(interaction) {
    const { teamId, playerId } = await resolveLinkedTeam(interaction.user.id);
    return { teamId, playerId };
  },

  async buildEmbed(sessionId, slots, analyticsMap) {
    const ready = slots.filter((slot) => slot.status === 'ready');
    const pending = slots.filter((slot) => slot.status === 'pending_lineup');
    const waiting = slots.filter((slot) => slot.status === 'waiting');

    const embed = new EmbedBuilder()
      .setTitle('🏆 Team Matchmaking Queue')
      .setColor(0x3b82f6)
      .setFooter({ text: `Session: ${sessionId.slice(0, 8)} | Ready teams: ${ready.length}` })
      .setTimestamp();

    // Set thumbnail to first ready team's logo if available
    if (ready.length > 0) {
      const firstReadyTeam = analyticsMap.get(ready[0].team_id);
      if (firstReadyTeam?.logo_url) {
        embed.setThumbnail(firstReadyTeam.logo_url);
      }
    }

    const formatSlot = async (slot) => {
      const metrics = analyticsMap.get(slot.team_id);
      const teamName = metrics?.team_name ?? `Team ${slot.team_id.slice(0, 8)}`;
      
      let rosterLabel = 'Roster: Current';
      if (slot.roster_source !== 'current' && slot.selected_league_id && slot.selected_season_id) {
        const leagueSeasonName = await getLeagueSeasonName(slot.selected_league_id, slot.selected_season_id);
        rosterLabel = `League: ${leagueSeasonName}`;
      } else if (slot.roster_source !== 'current') {
        rosterLabel = 'League: Unset';
      }

      let lineupInfo = '';
      if (slot.status === 'ready') {
        const lineupPlayers = await lineupPlayersForSlot(slot.id);
        const lineupSummary = await resolveLineupSummary(lineupPlayers);
        
        if (lineupSummary.starters.length > 0) {
          lineupInfo = `\n**Lineup:**\n${lineupSummary.starters.map(name => `• ${name}`).join('\n')}`;
        }
      }

      return `**${teamName}** ${metrics?.logo_url ? `[🏆](${metrics.logo_url})` : ''}
${buildTeamMetrics(metrics)}
${rosterLabel}
Captain: <@${slot.captain_discord_id}>
Status: ${slot.status.replace('_', ' ')}${lineupInfo}`;
    };

    if (ready.length === 0 && pending.length === 0 && waiting.length === 0) {
      embed.setDescription('No teams in the queue yet. Captains can join using the buttons below.');
      return embed;
    }

    if (ready.length > 0) {
      const readyFormatted = await Promise.all(ready.map(formatSlot));
      embed.addFields({ name: '✅ Ready Teams', value: readyFormatted.join('\n\n') });
    }

    if (pending.length > 0) {
      const pendingFormatted = await Promise.all(pending.map(formatSlot));
      embed.addFields({ name: '📝 Pending Lineups', value: pendingFormatted.join('\n\n') });
    }

    if (waiting.length > 0) {
      const waitingFormatted = await Promise.all(waiting.map(formatSlot));
      embed.addFields({ name: '⌛ Waiting Teams', value: waitingFormatted.join('\n\n') });
    }

    return embed;
  },

  buildComponents(sessionId, leagueOptions) {
    const joinRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`team_queue_join_${sessionId}`)
        .setLabel('Join Queue')
        .setStyle(ButtonStyle.Primary)
        .setEmoji('✅'),
      new ButtonBuilder()
        .setCustomId(`team_queue_leave_${sessionId}`)
        .setLabel('Leave Queue')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('❌')
    );

    const selectMenu = new StringSelectMenuBuilder()
      .setCustomId(`team_queue_league_${sessionId}`)
      .setPlaceholder('Select league & season or use current roster')
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions({
        label: 'Use Current Roster',
        value: 'current',
        description: 'Bypass league roster selection'
      });

    leagueOptions.slice(0, 24).forEach((option) => {
      selectMenu.addOptions({
        label: `${option.league_name} • Season ${option.season_number ?? 'N/A'}`,
        value: `${option.league_id}::${option.season_id}`,
        description: 'Use league season roster'
      });
    });

    const leagueRow = new ActionRowBuilder().addComponents(selectMenu);

    const lineupRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`team_queue_lineup_${sessionId}`)
        .setLabel('Edit Lineup')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('📝'),
      new ButtonBuilder()
        .setCustomId(`team_queue_confirm_${sessionId}`)
        .setLabel('Confirm Lineup')
        .setStyle(ButtonStyle.Success)
        .setEmoji('🔒')
    );

    return [joinRow, leagueRow, lineupRow];
  },

  buildLineupModal(slotId, roster) {
    const modal = new ModalBuilder()
      .setCustomId(`team_lineup_modal_${slotId}`)
      .setTitle('Confirm Match Lineup');

    const rosterNames = buildRosterSummary(roster);

    const rosterRow = new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('available_roster')
        .setLabel('Roster Reference (read-only)')
        .setStyle(TextInputStyle.Paragraph)
        .setValue(rosterNames.slice(0, 400))
        .setRequired(false)
    );

    const startersRow = new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('starters')
        .setLabel('Starters (comma separated gamertags)')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('e.g., Player1, Player2, Player3, Player4, Player5')
        .setRequired(true)
    );

    const benchRow = new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('bench')
        .setLabel('Bench Players (optional, comma separated)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
    );

    modal.addComponents(rosterRow, startersRow, benchRow);
    return modal;
  },

  buildPlayerSelectionComponents(slotId, roster) {
    const playerOptions = roster.map((player) => {
      const gamertag = (player.gamertag) 
        ? player.gamertag 
        : (player.player_name) 
          ? player.player_name 
          : player.player_id ?? 'Unknown';
      
      const position = (player.position) 
        ? player.position 
        : (player.player_position) 
          ? player.player_position 
          : 'Unknown';
      
      const captain = player.is_captain ? ' ⭐' : '';
      
      return {
        label: `${gamertag}${captain}`,
        description: position,
        value: player.player_id,
      };
    });

    const maxOptions = 25;
    const limitedOptions = playerOptions.slice(0, maxOptions);
    
    if (playerOptions.length > maxOptions) {
      limitedOptions.push({
        label: `... and ${playerOptions.length - maxOptions} more players`,
        description: 'Use the text modal for larger rosters',
        value: 'too_many_players',
      });
    }

    const selectMenu = new StringSelectMenuBuilder()
      .setCustomId(`team_player_select_${slotId}`)
      .setPlaceholder('Select exactly 5 starters')
      .setMinValues(5)
      .setMaxValues(5)
      .addOptions(limitedOptions);

    const row = new ActionRowBuilder().addComponents(selectMenu);
    return [row];
  },

  async handleJoin(interaction, session) {
    const { teamId, playerId } = await resolveLinkedTeam(interaction.user.id);

    if (!teamId || !playerId) {
      await interaction.reply({ content: '❌ Please link your player profile and ensure you are the team captain.', ephemeral: true });
      return null;
    }

    const { data: existing } = await supabase
      .from('team_match_queue_slots')
      .select('id')
      .eq('session_id', session.id)
      .eq('team_id', teamId)
      .neq('status', 'left')
      .maybeSingle();

    if (existing) {
      await interaction.reply({ content: '⚠️ Your team is already in the queue.', ephemeral: true });
      return { focusTeamId: teamId };
    }

    const { error } = await supabase
      .from('team_match_queue_slots')
      .insert({
        session_id: session.id,
        team_id: teamId,
        captain_player_id: playerId,
        captain_discord_id: interaction.user.id,
        status: 'waiting'
      });

    if (error) {
      console.error('Failed to join team queue', error);
      await interaction.reply({ content: '❌ Failed to join the queue. Try again later.', ephemeral: true });
      return null;
    }

    await interaction.reply({ content: '✅ Team joined the queue. Select a roster source and confirm lineup.', ephemeral: true });
    return { focusTeamId: teamId };
  },

  async handleLeave(interaction, session) {
    const { teamId } = await resolveLinkedTeam(interaction.user.id);

    if (!teamId) {
      await interaction.reply({ content: '❌ Could not resolve your linked team.', ephemeral: true });
      return null;
    }

    const { error } = await supabase
      .from('team_match_queue_slots')
      .update({ status: 'left', left_at: new Date().toISOString() })
      .eq('session_id', session.id)
      .eq('team_id', teamId)
      .neq('status', 'left');

    if (error) {
      console.error('Failed to leave team queue', error);
      await interaction.reply({ content: '❌ Failed to leave the queue.', ephemeral: true });
      return null;
    }

    await interaction.reply({ content: '✅ Team left the queue.', ephemeral: true });
    return { focusTeamId: teamId };
  },

  async handleLeagueSelect(interaction, slot) {
    const selection = interaction.values[0];
    const updates = {};

    if (selection === 'current') {
      updates.roster_source = 'current';
      updates.selected_league_id = null;
      updates.selected_season_id = null;
      updates.status = 'pending_lineup';
    } else {
      const [leagueId, seasonId] = selection.split('::');
      updates.roster_source = 'league';
      updates.selected_league_id = leagueId ?? null;
      updates.selected_season_id = seasonId ?? null;
      updates.status = 'pending_lineup';
    }

    const { error } = await supabase
      .from('team_match_queue_slots')
      .update(updates)
      .eq('id', slot.id);

    if (error) {
      console.error('Failed to update league selection', error);
      await interaction.reply({ content: '❌ Failed to update league selection.', ephemeral: true });
      return null;
    }

    const roster = await loadRoster({ ...slot, ...updates });
    const summary = buildRosterSummary(roster);

    await interaction.reply({
      content: `✅ League selection saved. Available roster:\n${summary}`,
      ephemeral: true
    });

    return { focusTeamId: slot.team_id };
  },

  async handleLineupModal(interaction, slot) {
    const roster = await loadRoster(slot);
    
    if (roster.length > 5) {
      const components = this.buildPlayerSelectionComponents(slot.id, roster);
      const embed = new EmbedBuilder()
        .setTitle('📝 Select Your Lineup')
        .setDescription(`Your roster has ${roster.length} players. Please select exactly 5 starters using the dropdown below.\n\n**Available Positions:** Point Guard, Shooting Guard, Lock, Power Forward, Center`)
        .setColor(0x3b82f6);
      
      await interaction.reply({ 
        embeds: [embed], 
        components,
        ephemeral: true 
      });
    } else {
      const modal = this.buildLineupModal(slot.id, roster);
      await interaction.showModal(modal);
    }
  },

  async handlePlayerSelection(interaction, slot) {
    const selectedPlayerIds = interaction.values;
    
    if (selectedPlayerIds.includes('too_many_players')) {
      const roster = await loadRoster(slot);
      const modal = this.buildLineupModal(slot.id, roster);
      await interaction.showModal(modal);
      return null;
    }
    
    if (selectedPlayerIds.length < 5) {
      await interaction.reply({ 
        content: '❌ Please select exactly 5 starters.', 
        ephemeral: true 
      });
      return null;
    }

    const roster = await loadRoster(slot);
    const rosterMap = new Map();
    roster.forEach((player) => {
      if (player.player_id) {
        rosterMap.set(player.player_id, player);
      }
    });

    await supabase
      .from('team_match_queue_lineup_players')
      .delete()
      .eq('slot_id', slot.id);

    const rows = selectedPlayerIds.map((playerId) => {
      const player = rosterMap.get(playerId);
      return {
        slot_id: slot.id,
        player_id: playerId,
        position: player ? (
          (player.position) 
            ? player.position 
            : (player.player_position) 
              ? player.player_position 
              : null
        ) : null,
        source: slot.roster_source ?? 'current',
        added_by: interaction.user.id
      };
    });

    const { error } = await supabase
      .from('team_match_queue_lineup_players')
      .insert(rows);

    if (error) {
      console.error('Failed to save lineup', error);
      await interaction.reply({ 
        content: '❌ Failed to save lineup. Please try again.', 
        ephemeral: true 
      });
      return null;
    }

    await supabase
      .from('team_match_queue_slots')
      .update({ status: 'ready' })
      .eq('id', slot.id);

    const playerNames = selectedPlayerIds.map(playerId => {
      const player = rosterMap.get(playerId);
      if (!player) return 'Unknown';
      
      const gamertag = (player.gamertag) 
        ? player.gamertag 
        : (player.player_name) 
          ? player.player_name 
          : player.player_id ?? 'Unknown';
      
      const captain = player.is_captain ? ' ⭐' : '';
      return `${gamertag}${captain}`;
    });

    const starters = playerNames.slice(0, 5);
    const message = `✅ **Lineup Confirmed!**\n\n**Starters:**\n${starters.map(name => `• ${name}`).join('\n')}`;

    await interaction.reply({ 
      content: message, 
      ephemeral: true 
    });

    return { focusTeamId: slot.team_id };
  },

  async handleLineupSubmit(interaction, slot) {
    const startersInput = interaction.fields.getTextInputValue('starters') ?? '';
    const benchInput = interaction.fields.getTextInputValue('bench') ?? '';

    const startersTokens = startersInput
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean);

    const benchTokens = benchInput
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean);

    if (startersTokens.length !== 5) {
      await interaction.reply({ content: '❌ Please provide exactly five starters.', ephemeral: true });
      return null;
    }

    const roster = await loadRoster(slot);
    const rosterMap = new Map();
    roster.forEach((player) => {
      const gamertag = (player.gamertag) 
        ? player.gamertag 
        : (player.player_name) 
          ? player.player_name 
          : null;
      
      if (gamertag) {
        rosterMap.set(gamertag.toLowerCase(), player);
      }
      if (player.player_id) {
        rosterMap.set(player.player_id.toLowerCase(), player);
      }
    });

    const resolveToken = (token) => rosterMap.get(token.toLowerCase());

    const startersResolved = startersTokens.map(resolveToken);

    if (startersResolved.some((player) => !player?.player_id)) {
      await interaction.reply({ content: '❌ One or more starters were not found on the roster.', ephemeral: true });
      return null;
    }

    const benchResolved = benchTokens.map(resolveToken).filter((player) => player?.player_id);

    const uniquePlayerIds = new Set();
    const duplicates = startersResolved.some((player) => {
      if (!player?.player_id) return true;
      if (uniquePlayerIds.has(player.player_id)) return true;
      uniquePlayerIds.add(player.player_id);
      return false;
    });

    if (duplicates) {
      await interaction.reply({ content: '❌ Duplicate players detected in starters.', ephemeral: true });
      return null;
    }

    benchResolved.forEach((player) => {
      if (player?.player_id) {
        uniquePlayerIds.add(player.player_id);
      }
    });

    await supabase
      .from('team_match_queue_lineup_players')
      .delete()
      .eq('slot_id', slot.id);

    const rows = [...startersResolved, ...benchResolved].map((player) => ({
      slot_id: slot.id,
      player_id: player.player_id,
      position: (player.position) 
        ? player.position 
        : (player.player_position) 
          ? player.player_position 
          : null,
      source: slot.roster_source ?? 'current',
      added_by: interaction.user.id
    }));

    const { error } = await supabase
      .from('team_match_queue_lineup_players')
      .insert(rows);

    if (error) {
      console.error('Failed to save lineup players', error);
      await interaction.reply({ content: '❌ Failed to save lineup.', ephemeral: true });
      return null;
    }

    await interaction.reply({ content: '✅ Lineup saved. Confirm when ready.', ephemeral: true });
    return { focusTeamId: slot.team_id };
  },

  async handleConfirm(interaction, slot) {
    try {
      await ensureDefaultLineup(slot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to confirm lineup.';
      await interaction.reply({ content: `❌ ${message}`, ephemeral: true });
      return null;
    }

    const { error } = await supabase
      .from('team_match_queue_slots')
      .update({ status: 'ready', ready_at: new Date().toISOString() })
      .eq('id', slot.id);

    if (error) {
      console.error('Failed to confirm lineup', error);
      await interaction.reply({ content: '❌ Failed to confirm lineup.', ephemeral: true });
      return null;
    }

    await interaction.reply({ content: '✅ Lineup confirmed. Waiting for opponent.', ephemeral: true });
    return { focusTeamId: slot.team_id };
  },

  async tryCreateMatch(sessionId) {
    const { slots, analyticsMap } = await fetchQueueState(sessionId);
    const readyTeams = slots.filter((slot) => slot.status === 'ready');

    if (readyTeams.length < TEAM_READY_THRESHOLD) {
      return null;
    }

    readyTeams.sort((a, b) => (a.ready_at ?? '').localeCompare(b.ready_at ?? ''));

    const teamA = readyTeams[0];
    const teamB = readyTeams[1];

    const { data: session } = await supabase
      .from('team_match_queue_sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle();

    if (!session) {
      return null;
    }

    const matchCode = Math.random().toString(36).substring(2, 8).toUpperCase();

    const { data: snapshot, error } = await supabase
      .from('match_snapshots')
      .insert({
        session_id: sessionId,
        guild_id: session.guild_id,
        match_code: matchCode,
        status: 'pending',
        team_a_captain: teamA.captain_discord_id,
        team_b_captain: teamB.captain_discord_id,
        team_a_id: teamA.team_id,
        team_b_id: teamB.team_id,
        team_a_slot_id: teamA.id,
        team_b_slot_id: teamB.id,
        league_id: teamA.selected_league_id ?? teamB.selected_league_id,
        league_season_id: teamA.selected_season_id ?? teamB.selected_season_id,
        lineups_confirmed_at: new Date().toISOString(),
        lineups_confirmed_by: teamA.captain_discord_id
      })
      .select('*')
      .maybeSingle();

    if (error || !snapshot) {
      console.error('Failed to create match snapshot', error);
      return null;
    }

    await supabase
      .from('team_match_queue_slots')
      .update({ status: 'matched' })
      .in('id', [teamA.id, teamB.id]);

    const [teamASummary, teamBSummary] = await Promise.all([
      persistMatchLineup(snapshot.id, teamA),
      persistMatchLineup(snapshot.id, teamB)
    ]);

    const teamAName = analyticsMap.get(teamA.team_id)?.team_name ?? `Team ${teamA.team_id.slice(0, 8)}`;
    const teamBName = analyticsMap.get(teamB.team_id)?.team_name ?? `Team ${teamB.team_id.slice(0, 8)}`;

    return {
      snapshot,
      teamA: {
        slot: teamA,
        name: teamAName,
        starters: teamASummary.starters,
        bench: teamASummary.bench
      },
      teamB: {
        slot: teamB,
        name: teamBName,
        starters: teamBSummary.starters,
        bench: teamBSummary.bench
      }
    };
  }
};

// Export helper functions
module.exports = TeamMatchQueueComponents;
module.exports.loadLeagueOptions = loadLeagueOptions;
module.exports.fetchQueueState = fetchQueueState;
