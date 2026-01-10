/**
 * Fuzzy matching utilities for gamertag search
 */

/**
 * Find similar gamertags using fuzzy matching
 * @param {string} searchTag - The tag to search for
 * @param {Array} players - Array of player objects with gamertag and alternate_gamertag
 * @returns {string[]} - Array of top 3 similar gamertags
 */
function findSimilarGamertags(searchTag, players) {
  const scores = [];

  for (const player of players) {
    const tags = [player.gamertag, player.alternate_gamertag].filter(Boolean);
    
    for (const tag of tags) {
      if (!tag) continue;
      
      const lowerTag = tag.toLowerCase();
      let score = 0;

      // Check if search tag is contained in gamertag or vice versa
      if (lowerTag.includes(searchTag) || searchTag.includes(lowerTag)) {
        score += 10;
      }

      // Calculate Levenshtein-like similarity
      const maxLen = Math.max(searchTag.length, lowerTag.length);
      const matches = countMatchingChars(searchTag, lowerTag);
      score += (matches / maxLen) * 20;

      scores.push({ tag, score });
    }
  }

  // Sort by score and return top 3
  return scores
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((s) => s.tag);
}

/**
 * Count matching characters at the same position
 * @param {string} str1 - First string
 * @param {string} str2 - Second string
 * @returns {number} - Number of matching characters
 */
function countMatchingChars(str1, str2) {
  let matches = 0;
  const minLen = Math.min(str1.length, str2.length);
  
  for (let i = 0; i < minLen; i++) {
    if (str1[i] === str2[i]) matches++;
  }
  
  return matches;
}

module.exports = {
  findSimilarGamertags,
  countMatchingChars
};
