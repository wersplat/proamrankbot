# Database Schema Accuracy Report

Generated: 2026-01-10

## Summary

This report documents schema mismatches between the codebase and the actual Supabase database schema.

## ✅ Fixed Issues

### 1. Column Name Corrections
- **Fixed**: `rp` → `player_rp` in `commands/stats.js` and `commands/myrank.js`
- **Reason**: The `players` table uses `player_rp`, not `rp`

### 2. Removed Non-Existent Column References
- **Removed**: `draft_rating` references (column doesn't exist in `players` table)
- **Removed**: `platform` references (column doesn't exist in `players` table)
- **Files affected**: `commands/stats.js`, `commands/myrank.js`

### 3. Removed Non-Existent Table References
- **Removed**: `event_registrations` table references
- **Files affected**: `commands/stats.js`

## ⚠️ Remaining Issues

### Tables Referenced But Don't Exist

1. **`events` table**
   - Referenced in:
     - `commands/admin/award_mvp.js`
     - `commands/leaderboard.js`
     - `events/paymentSelectHandler.js`
     - `stripe/webhookHandler.js` (via `event_registrations`)
   - **Note**: `tournaments` table exists - may need to use that instead

2. **`event_registrations` table**
   - Referenced in:
     - `commands/stats.js` (already fixed - removed)
     - `stripe/webhookHandler.js`
   - **Action Required**: Update or remove these references

## ✅ Verified Accurate Schema References

### Tables That Exist and Are Used Correctly
- ✅ `players` - Core player data (with corrected column names)
- ✅ `teams` - Team information
- ✅ `team_rosters` - Team roster assignments
- ✅ `player_stats` - Individual game statistics
- ✅ `player_awards` - Player achievements/awards
- ✅ `player_handles` - Player gamertag history
- ✅ `player_videos` - Player videos
- ✅ `tournaments` - Tournament information
- ✅ `event_results` - Tournament/event results
- ✅ `league_seasons` - League season information
- ✅ `matches` - Match data
- ✅ `draft_pool` - Draft pool data

### Correct Column Names in `players` Table
- ✅ `id` (uuid)
- ✅ `gamertag` (text)
- ✅ `alternate_gamertag` (text)
- ✅ `discord_id` (text)
- ✅ `position` (USER-DEFINED enum)
- ✅ `current_team_id` (uuid)
- ✅ `player_rp` (integer) - **Note**: NOT `rp`
- ✅ `player_rank_score` (double precision)
- ✅ `salary_tier` (USER-DEFINED enum)
- ✅ `monthly_value` (integer)
- ✅ `is_rookie` (boolean)
- ✅ `crewName` (text)
- ✅ `currentTeamName` (text)
- ✅ `twitch` (text)
- ✅ `twitter_id` (text)
- ✅ `instagram_url` (text)
- ✅ `youtube_url` (text)
- ✅ `tiktok_url` (text)
- ✅ `discord_url` (text)
- ✅ `facebook_url` (text)

### Correct Column Names in `teams` Table
- ✅ `id` (uuid)
- ✅ `name` (text)
- ✅ `logo_url` (text)
- ✅ `current_rp` (integer)
- ✅ `elo_rating` (double precision)
- ✅ `global_rank` (integer)
- ✅ `leaderboard_tier` (text)
- ✅ `player_rank_score` (double precision)
- ✅ `money_won` (integer)
- ✅ `is_active` (boolean)

## Recommendations

1. **Review `events` table usage**: Determine if `tournaments` table should be used instead, or if `events` table needs to be created
2. **Review `event_registrations` usage**: Either create this table or refactor code to use alternative approach
3. **Add TypeScript types**: Consider generating TypeScript types from the database schema to catch these issues at compile time
4. **Add schema validation**: Consider adding runtime validation for database queries

## Files Modified

1. ✅ `commands/stats.js` - Fixed column references and removed non-existent fields
2. ✅ `commands/myrank.js` - Fixed column references and removed non-existent fields

## Files That May Need Updates

1. ⚠️ `commands/admin/award_mvp.js` - References `events` table
2. ⚠️ `commands/leaderboard.js` - References `events` table
3. ⚠️ `events/paymentSelectHandler.js` - References `events` table
4. ⚠️ `stripe/webhookHandler.js` - References `event_registrations` table
