const supabase = require('../supabase/serviceClient');

const POSITIONS = ['Point Guard', 'Shooting Guard', 'Lock', 'Power Forward', 'Center'];

/**
 * Process matchmaking for a queue session
 * @param {string} sessionId - The queue session ID
 * @returns {Promise<Object|null>} Matchmaking result or null if not enough players
 */
async function processMatchmaking(sessionId) {
  const { data: slots, error } = await supabase
    .from('match_queue_slots')
    .select('*')
    .eq('session_id', sessionId)
    .eq('status', 'waiting');

  if (error || !slots || slots.length < 10) {
    return null;
  }

  const waitingSlots = slots.filter((s) => s.status === 'waiting');
  if (waitingSlots.length < 10) {
    return null;
  }

  const playersWithRanks = await Promise.all(
    waitingSlots.map(async (slot) => {
      const { data: player } = await supabase
        .from('players')
        .select('player_rank_score')
        .eq('id', slot.player_id)
        .maybeSingle();

      return {
        ...slot,
        rankScore: player?.player_rank_score ?? 0
      };
    })
  );

  const teamA = [];
  const teamB = [];

  const positionCount = new Map();
  playersWithRanks.forEach((slot) => {
    positionCount.set(slot.position, (positionCount.get(slot.position) || 0) + 1);
  });

  let teamAStrength = 0;
  let teamBStrength = 0;

  for (const position of POSITIONS) {
    const available = playersWithRanks.filter(
      (p) => p.position === position && !teamA.includes(p) && !teamB.includes(p)
    );

    if (available.length >= 2) {
      available.sort((a, b) => b.rankScore - a.rankScore);

      const p1 = available[0];
      const p2 = available[1];

      if (teamAStrength <= teamBStrength) {
        teamA.push(p1);
        teamB.push(p2);
        teamAStrength += p1.rankScore;
        teamBStrength += p2.rankScore;
      } else {
        teamA.push(p2);
        teamB.push(p1);
        teamAStrength += p2.rankScore;
        teamBStrength += p1.rankScore;
      }
    }
  }

  if (teamA.length < 5 || teamB.length < 5) {
    return null;
  }

  for (const player of teamA) {
    await supabase
      .from('match_queue_slots')
      .update({ assigned_team: 'team_a', status: 'matched' })
      .eq('id', player.id);
  }

  for (const player of teamB) {
    await supabase
      .from('match_queue_slots')
      .update({ assigned_team: 'team_b', status: 'matched' })
      .eq('id', player.id);
  }

  const { data: session } = await supabase
    .from('match_queue_sessions')
    .select('guild_id')
    .eq('id', sessionId)
    .maybeSingle();

  if (!session) {
    return null;
  }

  const matchCode = generateMatchCode();

  const { data: matchSnapshot, error: snapshotError } = await supabase
    .from('match_snapshots')
    .insert({
      session_id: sessionId,
      guild_id: session.guild_id,
      match_code: matchCode,
      status: 'pending',
      team_a_captain: teamA[0].discord_id,
      team_b_captain: teamB[0].discord_id
    })
    .select()
    .maybeSingle();

  if (snapshotError || !matchSnapshot) {
    console.error('Failed to create match snapshot:', snapshotError);
    return null;
  }

  return {
    matchSnapshot,
    teamA: teamA.map((p) => p.discord_id),
    teamB: teamB.map((p) => p.discord_id),
    teamAStrength,
    teamBStrength
  };
}

function generateMatchCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

module.exports = {
  processMatchmaking,
  generateMatchCode
};
