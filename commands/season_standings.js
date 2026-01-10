const {
  SlashCommandBuilder,
  ModalBuilder,
  ActionRowBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const supabase = require('../supabase/client');
const { buildStandingsEmbed } = require('../utils/embedHelpers');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('season_standings')
    .setDescription('View full season standings via modal input'),

  async execute(interaction) {
    const modal = new ModalBuilder()
      .setCustomId('seasonStandingsModal')
      .setTitle('Season Standings');

    const seasonInput = new TextInputBuilder()
      .setCustomId('seasonInput')
      .setLabel('Season (e.g., "UPA S3")')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(seasonInput));

    await interaction.showModal(modal);

    let submitted;
    try {
      submitted = await interaction.awaitModalSubmit({
        filter: i => i.customId === 'seasonStandingsModal' && i.user.id === interaction.user.id,
        time: 60000,
      });
    } catch {
      return interaction.followUp({
        content: 'Modal timed out. Please try again.',
        ephemeral: true,
      });
    }

    await submitted.deferReply({ ephemeral: true });

    const seasonQuery = submitted.fields.getTextInputValue('seasonInput');

    const seasonMatch = await findSeasonByName(seasonQuery);
    if (seasonMatch.error) {
      return submitted.editReply({ content: seasonMatch.error, ephemeral: true });
    }

    const { data: standings, error } = await supabase
      .from('league_results')
      .select('*')
      .eq('season_id', seasonMatch.id)
      .order('wins', { ascending: false })
      .order('win_percentage', { ascending: false });

    if (error) {
      console.error('Error fetching season standings:', error);
      return submitted.editReply({ content: 'Error fetching season standings.', ephemeral: true });
    }

    if (!standings || standings.length === 0) {
      return submitted.editReply({ content: 'No standings found for that season.', ephemeral: true });
    }

    const pageCount = Math.ceil(standings.length / 10);
    
    // Send paginated embeds
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      const embed = buildStandingsEmbed(standings, seasonMatch.record, pageIndex + 1, pageCount);
      
      if (pageIndex === 0) {
        await submitted.editReply({ embeds: [embed], ephemeral: true });
      } else {
        await submitted.followUp({ embeds: [embed], ephemeral: true });
      }
    }
  },
};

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

async function findSeasonByName(query) {
  const input = query.trim().toLowerCase();
  const { data: seasons, error } = await supabase
    .from('league_seasons')
    .select('id, league_name, season_number, year');

  if (error) {
    console.error('Error fetching seasons:', error);
    return { error: 'Error fetching seasons.' };
  }
  if (!seasons || seasons.length === 0) {
    return { error: 'No seasons found.' };
  }

  let best = null;
  let bestScore = -Infinity;
  for (const s of seasons) {
    const name = `${s.league_name || ''} s${s.season_number || ''} ${s.year || ''}`.trim().toLowerCase();
    const dist = levenshtein(input, name);
    const sim = 1 - dist / Math.max(input.length, name.length, 1);
    const exact = input === name;
    const contains = name.includes(input);
    const score = exact ? 2 : contains ? 1.5 + sim : sim;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }

  if (!best || bestScore < 0.3) {
    return { error: 'No matching season found. Try a clearer season name (e.g., "UPA S3").' };
  }
  return { id: best.id, record: best };
}

