const { SlashCommandBuilder } = require('discord.js');
const supabase = require('../supabase/client');
const { EmbedBuilder } = require('discord.js');
const { formatNumber, formatPercent } = require('../utils/embedHelpers');

// Simple Levenshtein distance for fuzzy matching
function levenshtein(a, b) {
  const an = a.length;
  const bn = b.length;
  if (an === 0) return bn;
  if (bn === 0) return an;
  const matrix = Array.from({ length: an + 1 }, () => Array(bn + 1).fill(0));
  for (let i = 0; i <= an; i++) matrix[i][0] = i;
  for (let j = 0; j <= bn; j++) matrix[0][j] = j;
  for (let i = 1; i <= an; i++) {
    for (let j = 1; j <= bn; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[an][bn];
}

async function findTeamByName(query) {
  const input = query.trim().toLowerCase();
  const { data: teams, error } = await supabase
    .from('teams')
    .select('id, name');

  if (error) {
    console.error('Error fetching teams:', error);
    return { error: 'Error fetching teams.' };
  }
  if (!teams || teams.length === 0) {
    return { error: 'No teams found.' };
  }

  let best = null;
  let bestScore = -Infinity;
  for (const t of teams) {
    const name = (t.name || '').toLowerCase();
    const dist = levenshtein(input, name);
    const sim = 1 - dist / Math.max(input.length, name.length, 1);
    const exact = input === name;
    const contains = name.includes(input);
    const score = exact ? 2 : contains ? 1.5 + sim : sim;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }

  if (!best || bestScore < 0.3) {
    return { error: 'No matching team found. Try a clearer team name.' };
  }
  return { id: best.id, record: best };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('teamprofile')
    .setDescription('View detailed team profile with roster and stats')
    .addStringOption(option =>
      option.setName('team')
        .setDescription('Team name or ID (fuzzy matching supported)')
        .setRequired(true)),

  async execute(interaction) {
    const teamInput = interaction.options.getString('team');
    let team;

    // Try to parse as ID first (UUID)
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(teamInput);
    
    if (isUuid) {
      const { data: teamById, error: teamError } = await supabase
        .from('teams')
        .select('*')
        .eq('id', teamInput)
        .single();

      if (!teamError && teamById) {
        team = teamById;
      }
    }

    // If no exact ID match, try fuzzy matching by name
    if (!team) {
      const { team: matchedTeam, error: matchError } = await findTeamByName(teamInput);
      if (matchError) {
        return interaction.reply({ content: matchError, ephemeral: true });
      }
      if (matchedTeam) {
        const { data: teamData, error: fetchError } = await supabase
          .from('teams')
          .select('*')
          .eq('id', matchedTeam.id)
          .single();
        
        if (!fetchError && teamData) {
          team = teamData;
        }
      }
    }

    if (!team) {
      return interaction.reply({ 
        content: `No team found matching "${teamInput}". Try using the exact team name or ID.`, 
        ephemeral: true 
      });
    }

    // Get team roster
    const { data: roster, error: rosterError } = await supabase
      .from('team_rosters')
      .select(`
        *,
        players(gamertag, position, player_rp, salary_tier)
      `)
      .eq('team_id', team.id);

    if (rosterError) {
      console.error('Error fetching roster:', rosterError);
      return interaction.reply({ content: 'Error fetching roster data.', ephemeral: true });
    }

    // Build embed
    const embed = new EmbedBuilder()
      .setTitle(`${team.name} — Team Profile`)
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
    if (team.elo_rating) {
      teamInfo.push(`**ELO:** ${team.elo_rating.toFixed(1)}`);
    }
    if (team.money_won) {
      teamInfo.push(`**Money Won:** $${formatNumber(team.money_won)}`);
    }

    if (teamInfo.length > 0) {
      embed.addFields({ name: 'Team Info', value: teamInfo.join(' | '), inline: false });
    }

    // Add roster
    if (roster && roster.length > 0) {
      const rosterText = roster.slice(0, 15).map((entry, idx) => {
        const player = entry.players || {};
        const rp = player.player_rp || 0;
        const position = player.position || 'N/A';
        const salaryTier = player.salary_tier || 'N/A';
        return `${idx + 1}. **${player.gamertag || 'Unknown'}** (${position}) — RP: ${formatNumber(rp)} | Tier: ${salaryTier}`;
      }).join('\n');
      
      embed.addFields({ name: 'Roster', value: rosterText, inline: false });
      
      if (roster.length > 15) {
        embed.setFooter({ text: `Showing first 15 of ${roster.length} players` });
      } else {
        embed.setFooter({ text: `${roster.length} player${roster.length !== 1 ? 's' : ''}` });
      }
    } else {
      embed.addFields({ name: 'Roster', value: 'No players on roster.', inline: false });
    }

    // Add team colors if available
    if (team.color_primary || team.color_secondary) {
      const colors = [];
      if (team.color_primary) colors.push(`Primary: ${team.color_primary}`);
      if (team.color_secondary) colors.push(`Secondary: ${team.color_secondary}`);
      if (team.color_accent) colors.push(`Accent: ${team.color_accent}`);
      if (colors.length > 0) {
        embed.addFields({ name: 'Team Colors', value: colors.join(' | '), inline: false });
      }
    }

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
