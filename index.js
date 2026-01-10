require('dotenv').config();
const { Client, GatewayIntentBits, Collection, Events, REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');

// Create a new client instance
const { Partials } = require('discord.js');
const client = new Client({ 
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates
  ],
  partials: [Partials.Channel]
});

// Create a collection for commands
client.commands = new Collection();

function loadCommandFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      loadCommandFiles(fullPath);
      continue;
    }
    if (!entry.name.endsWith('.js')) continue;

    const command = require(fullPath);
    if ('data' in command && 'execute' in command) {
      client.commands.set(command.data.name, command);
    } else {
      console.log(`[WARNING] The command at ${fullPath} is missing a required "data" or "execute" property.`);
    }
  }
}

// Load command files (recursively to include admin/ subfolder)
loadCommandFiles(path.join(__dirname, 'commands'));

// When the client is ready, run this code (only once)
client.once(Events.ClientReady, c => {
  console.log(`Ready! Logged in as ${c.user.tag}`);
  
  // Set up Discord client for match handlers
  const MatchDiscordComponents = require('./handlers/matchDiscord');
  MatchDiscordComponents.setClient(client);
});

// Handle all interactions
client.on(Events.InteractionCreate, async interaction => {
  // Load event handlers
  const eventsPath = path.join(__dirname, 'events');
  const eventFiles = fs.readdirSync(eventsPath).filter(file => file.endsWith('.js'));
  
  // Handle slash commands
  if (interaction.isChatInputCommand()) {
    const command = interaction.client.commands.get(interaction.commandName);

    if (!command) {
      console.error(`No command matching ${interaction.commandName} was found.`);
      return;
    }

    try {
      await command.execute(interaction);
    } catch (error) {
      console.error(error);
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ content: 'There was an error while executing this command!', ephemeral: true });
      } else {
        await interaction.reply({ content: 'There was an error while executing this command!', ephemeral: true });
      }
    }
    return;
  }
  
  // Handle button, modal, and select menu interactions via event handlers
  for (const file of eventFiles) {
    const filePath = path.join(eventsPath, file);
    const eventHandler = require(filePath);
    
    if (eventHandler.name === Events.InteractionCreate) {
      try {
        await eventHandler.execute(interaction);
      } catch (error) {
        console.error(`Error in ${file}:`, error);
      }
    }
  }
});

// Log in to Discord with your client's token
client.login(process.env.DISCORD_TOKEN);
