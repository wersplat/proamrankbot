require('dotenv').config();
const { REST, Routes } = require('discord.js');

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const guildId = process.env.DISCORD_GUILD_ID; // optional: if set, clears guild commands

if (!token || !clientId) {
  console.error('Missing DISCORD_TOKEN or DISCORD_CLIENT_ID in env.');
  process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(token);

async function main() {
  try {
    const route = guildId
      ? Routes.applicationGuildCommands(clientId, guildId)
      : Routes.applicationCommands(clientId);

    console.log(`Clearing all ${guildId ? 'guild' : 'global'} commands...`);
    
    // Fetch existing commands first to show what we're clearing
    const existing = await rest.get(route);
    console.log(`Found ${existing.length} existing command(s):`);
    existing.forEach(cmd => {
      console.log(`  - /${cmd.name}`);
    });

    // Try to clear all commands at once
    try {
      await rest.put(route, { body: [] });
      console.log(`\n✅ Successfully cleared all commands${guildId ? ` for guild ${guildId}` : ' (global)'}.`);
    } catch (clearError) {
      // If we get the Entry Point error, handle it separately
      if (clearError.code === 50240) {
        console.log('\n⚠️  Entry Point command detected. Deleting commands individually...');
        
        // Delete each command individually
        const deletePromises = existing.map(async (cmd) => {
          try {
            const deleteRoute = guildId
              ? Routes.applicationGuildCommand(clientId, guildId, cmd.id)
              : Routes.applicationCommand(clientId, cmd.id);
            
            await rest.delete(deleteRoute);
            console.log(`  ✓ Deleted /${cmd.name}`);
            return true;
          } catch (err) {
            // Entry Point commands might fail, that's okay
            if (err.code === 50240) {
              console.log(`  ⚠ Skipped /${cmd.name} (Entry Point command - delete manually in Discord Developer Portal if needed)`);
            } else {
              console.log(`  ✗ Failed to delete /${cmd.name}: ${err.message}`);
            }
            return false;
          }
        });

        await Promise.all(deletePromises);
        console.log(`\n✅ Finished clearing commands${guildId ? ` for guild ${guildId}` : ' (global)'}.`);
      } else {
        throw clearError;
      }
    }
    
    console.log('\nTo redeploy commands, run: npm run deploy:commands');
  } catch (error) {
    console.error('Failed to clear commands:', error);
    process.exit(1);
  }
}

main();
