const { EmbedBuilder } = require('discord.js');

// Color constants based on tiers
const TIER_COLORS = {
  'S-Tier': 0xFFD700, // Gold
  'A-Tier': 0x3498DB, // Blue
  'B-Tier': 0x2ECC71, // Green
  'C-Tier': 0xF1C40F, // Yellow
  'D-Tier': 0x95A5A6, // Gray
  'GOLD': 0xFFD700,
  'SILVER': 0xC0C0C0,
  'BRONZE': 0xCD7F32,
};

// Helper function to get color based on RP or tier
function getTierColor(rp, tier) {
  if (tier) {
    return TIER_COLORS[tier] || 0x5865F2; // Default Discord blue
  }
  
  if (rp >= 1500) return TIER_COLORS['S-Tier'];
  if (rp >= 1300) return TIER_COLORS['A-Tier'];
  if (rp >= 1100) return TIER_COLORS['B-Tier'];
  if (rp >= 900) return TIER_COLORS['C-Tier'];
  return TIER_COLORS['D-Tier'];
}

// Helper function to determine draft tier from RP
function getDraftTier(rp) {
  if (rp >= 1500) return 'S-Tier';
  if (rp >= 1300) return 'A-Tier';
  if (rp >= 1100) return 'B-Tier';
  if (rp >= 900) return 'C-Tier';
  return 'D-Tier';
}

// Format number with commas
function formatNumber(num) {
  if (num === null || num === undefined) return 'N/A';
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// Format percentage
function formatPercent(value, decimals = 1) {
  if (value === null || value === undefined) return 'N/A';
  return `${(value * 100).toFixed(decimals)}%`;
}

/**
 * Build a rank embed for player rank display
 */
function buildRankEmbed(player, globalRank, totalPlayers, team) {
  const rp = player.player_rp || 0;
  const tier = getDraftTier(rp);
  const rankPercentile = totalPlayers ? (((totalPlayers - globalRank + 1) / totalPlayers) * 100).toFixed(1) : 'N/A';
  
  const embed = new EmbedBuilder()
    .setTitle(`${player.gamertag} — Rank Details`)
    .setColor(getTierColor(rp, tier))
    .addFields(
      { name: 'RP', value: `${formatNumber(rp)}`, inline: true },
      { name: 'Global Rank', value: `#${formatNumber(globalRank)} of ${formatNumber(totalPlayers)}`, inline: true },
      { name: 'Percentile', value: `${rankPercentile}th`, inline: true },
      { name: 'Draft Tier', value: tier, inline: true }
    )
    .setTimestamp(new Date());
  
  if (team?.logo_url) {
    embed.setThumbnail(team.logo_url);
  }
  
  if (player.alternate_gamertag) {
    embed.setDescription(`Also known as ${player.alternate_gamertag}`);
  }
  
  return embed;
}

/**
 * Build a stats embed for player statistics
 */
function buildStatsEmbed(player, globalRank, totalPlayers, awardsCount, team) {
  const rp = player.player_rp || 0;
  const tier = getDraftTier(rp);
  const rankPercentile = totalPlayers ? (((totalPlayers - globalRank + 1) / totalPlayers) * 100).toFixed(1) : 'N/A';
  
  const positionNames = {
    'PG': 'Point Guard',
    'SG': 'Shooting Guard',
    'SF': 'Small Forward',
    'PF': 'Power Forward',
    'C': 'Center'
  };
  
  const positionName = positionNames[player.position] || player.position || 'Unknown';
  
  const embed = new EmbedBuilder()
    .setTitle(`${player.gamertag} — Player Stats`)
    .setColor(getTierColor(rp, tier))
    .addFields(
      { name: 'Position', value: positionName, inline: true },
      { name: 'Team', value: team?.name || 'Free Agent', inline: true },
      { name: 'Salary Tier', value: player.salary_tier || 'Unassigned', inline: true },
      { name: 'RP', value: `${formatNumber(rp)}`, inline: true },
      { name: 'Global Rank', value: `#${formatNumber(globalRank)} of ${formatNumber(totalPlayers)} (${rankPercentile}th pct)`, inline: true },
      { name: 'Draft Tier', value: tier, inline: true },
      { name: 'Awards', value: `${awardsCount || 0}`, inline: false }
    )
    .setTimestamp(new Date());
  
  if (team?.logo_url) {
    embed.setThumbnail(team.logo_url);
  }
  
  return embed;
}

/**
 * Build a leaderboard embed for tournaments
 */
function buildLeaderboardEmbed(tournament, results) {
  const embed = new EmbedBuilder()
    .setTitle(`${tournament.name} — Leaderboard`)
    .setColor(0x5865F2)
    .setTimestamp(new Date());
  
  if (tournament.description) {
    embed.setDescription(tournament.description);
  }
  
  if (tournament.banner_url) {
    embed.setThumbnail(tournament.banner_url);
  }
  
  // Add tournament details
  const details = [];
  if (tournament.start_date && tournament.end_date) {
    details.push(`**Dates:** ${new Date(tournament.start_date).toLocaleDateString()} - ${new Date(tournament.end_date).toLocaleDateString()}`);
  }
  if (tournament.prize_pool) {
    details.push(`**Prize Pool:** $${formatNumber(tournament.prize_pool)}`);
  }
  if (tournament.tier) {
    details.push(`**Tier:** ${tournament.tier}`);
  }
  
  if (details.length > 0) {
    embed.addFields({ name: 'Tournament Details', value: details.join('\n'), inline: false });
  }
  
  // Add leaderboard entries
  if (results && results.length > 0) {
    const leaderboardEntries = results.slice(0, 10).map((result, index) => {
      const position = result.final_placement || index + 1;
      const medal = position === 1 ? '🥇' : position === 2 ? '🥈' : position === 3 ? '🥉' : `${position}.`;
      const record = `${result.wins || 0}-${result.losses || 0}`;
      const winPct = result.win_percentage ? formatPercent(result.win_percentage) : 'N/A';
      return `${medal} **${result.team_name || 'Unknown Team'}** — ${record} (${winPct})`;
    });
    
    embed.addFields({ 
      name: 'Top Teams', 
      value: leaderboardEntries.join('\n') || 'No results yet',
      inline: false 
    });
    
    embed.setFooter({ text: `Showing top ${Math.min(results.length, 10)} teams` });
  } else {
    embed.addFields({ name: 'Results', value: 'No results available yet.', inline: false });
  }
  
  return embed;
}

/**
 * Build a season stats embed
 */
function buildSeasonStatsEmbed(stats, playerName) {
  const embed = new EmbedBuilder()
    .setTitle(`${playerName} — ${stats.league_name || 'League'} S${stats.season_number || '?'}`)
    .setColor(0x5865F2)
    .addFields(
      { name: 'Team', value: stats.season_team_name || 'Free Agent', inline: true },
      { name: 'Games Played', value: `${stats.games_played || 0}`, inline: true },
      { name: 'Division', value: stats.division_name || 'N/A', inline: true },
      { name: 'Per Game Stats', value: `PPG: ${stats.ppg || 0} | APG: ${stats.apg || 0} | RPG: ${stats.rpg || 0}`, inline: false },
      { name: 'Per Game Stats (cont.)', value: `SPG: ${stats.spg || 0} | BPG: ${stats.bpg || 0} | TPG: ${stats.tpg || 0}`, inline: false },
      { name: 'Shooting Percentages', value: `FG%: ${stats.fg_pct ? formatPercent(stats.fg_pct) : 'N/A'} | 3P%: ${stats.three_pt_pct ? formatPercent(stats.three_pt_pct) : 'N/A'} | FT%: ${stats.ft_pct ? formatPercent(stats.ft_pct) : 'N/A'}`, inline: false },
      { name: 'Performance', value: `Avg Performance Score: ${stats.avg_performance_score || 'N/A'}`, inline: false }
    )
    .setTimestamp(new Date());
  
  // Add season ranks if available
  const ranks = [];
  if (stats.season_points_rank) ranks.push(`Points: #${stats.season_points_rank}`);
  if (stats.season_assists_rank) ranks.push(`Assists: #${stats.season_assists_rank}`);
  if (stats.season_rebounds_rank) ranks.push(`Rebounds: #${stats.season_rebounds_rank}`);
  if (stats.season_performance_rank) ranks.push(`Performance: #${stats.season_performance_rank}`);
  
  if (ranks.length > 0) {
    embed.addFields({ name: 'Season Ranks', value: ranks.join(' | '), inline: false });
  }
  
  if (stats.potential_season_award) {
    embed.addFields({ name: 'Awards', value: stats.potential_season_award, inline: false });
  }
  
  return embed;
}

/**
 * Build a standings embed for league seasons
 */
function buildStandingsEmbed(standings, seasonInfo, page = 1, totalPages = 1) {
  const header = standings[0] || {};
  const embed = new EmbedBuilder()
    .setTitle(`${header.league_name || 'League'} S${header.season_number || '?'} — Standings`)
    .setColor(0x5865F2)
    .setTimestamp(new Date());
  
  if (totalPages > 1) {
    embed.setFooter({ text: `Page ${page} of ${totalPages}` });
  }
  
  // Add standings entries (max 10 per page)
  const startIdx = (page - 1) * 10;
  const endIdx = Math.min(startIdx + 10, standings.length);
  const pageStandings = standings.slice(startIdx, endIdx);
  
  if (pageStandings.length > 0) {
    const standingsText = pageStandings.map((row, idx) => {
      const rank = row.final_placement || (startIdx + idx + 1);
      const record = `${row.wins || 0}-${row.losses || 0}`;
      const winPct = row.win_percentage ? formatPercent(row.win_percentage) : 'N/A';
      const pf = formatNumber(row.points_for || 0);
      const pa = formatNumber(row.points_against || 0);
      return `#${rank} **${row.team_name || 'Unknown'}** — ${record} (${winPct}) | PF: ${pf} | PA: ${pa}`;
    }).join('\n');
    
    embed.addFields({ name: 'Standings', value: standingsText, inline: false });
  } else {
    embed.addFields({ name: 'Standings', value: 'No standings available.', inline: false });
  }
  
  return embed;
}

/**
 * Build a roster embed for team rosters
 */
function buildRosterEmbed(team, roster) {
  const embed = new EmbedBuilder()
    .setTitle(`${team.name} — Roster`)
    .setColor(0x5865F2)
    .setTimestamp(new Date());
  
  if (team.logo_url) {
    embed.setThumbnail(team.logo_url);
  }
  
  // Add team info
  const teamInfo = [];
  if (team.current_rp !== null && team.current_rp !== undefined) {
    teamInfo.push(`**RP:** ${formatNumber(team.current_rp)}`);
  }
  if (team.global_rank) {
    teamInfo.push(`**Global Rank:** #${formatNumber(team.global_rank)}`);
  }
  if (team.leaderboard_tier) {
    teamInfo.push(`**Tier:** ${team.leaderboard_tier}`);
  }
  
  if (teamInfo.length > 0) {
    embed.addFields({ name: 'Team Info', value: teamInfo.join(' | '), inline: false });
  }
  
  // Add roster
  if (roster && roster.length > 0) {
    const rosterText = roster.map((entry, idx) => {
      const player = entry.players || {};
      const rp = player.player_rp || 0;
      return `${idx + 1}. **${player.gamertag || 'Unknown'}** (${player.position || 'N/A'}) — RP: ${formatNumber(rp)}`;
    }).join('\n');
    
    embed.addFields({ name: 'Roster', value: rosterText, inline: false });
    embed.setFooter({ text: `${roster.length} player${roster.length !== 1 ? 's' : ''}` });
  } else {
    embed.addFields({ name: 'Roster', value: 'No players on roster.', inline: false });
  }
  
  return embed;
}

/**
 * Build a confirmation embed for admin actions
 */
function buildConfirmationEmbed(title, description, fields = [], color = 0x2ECC71) {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setDescription(description)
    .setColor(color)
    .setTimestamp(new Date());
  
  if (fields.length > 0) {
    embed.addFields(fields);
  }
  
  return embed;
}

module.exports = {
  buildRankEmbed,
  buildStatsEmbed,
  buildLeaderboardEmbed,
  buildSeasonStatsEmbed,
  buildStandingsEmbed,
  buildRosterEmbed,
  buildConfirmationEmbed,
  getTierColor,
  getDraftTier,
  formatNumber,
  formatPercent,
  TIER_COLORS,
};
