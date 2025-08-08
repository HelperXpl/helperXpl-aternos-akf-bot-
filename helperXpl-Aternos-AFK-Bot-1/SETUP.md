# Setup Instructions for Aternos AFK Bot

## Getting Your Gemini API Key

1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey)
2. Sign in with your Google account
3. Click "Create API Key" 
4. Copy the generated API key

## Setting Up Your Bot

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Add Your API Key**
   - Open the `.env` file in this folder
   - Replace `YOUR_GEMINI_API_KEY_HERE` with your actual Gemini API key
   - Example: `GEMINI_API_KEY=AIzaSyC1234567890abcdefg...`

3. **Configure Bot Settings**
   - Edit `settings.json` to configure your bot:
     - Change the username in `bot-account.username`
     - Update server details in the `server` section
     - Adjust other settings as needed

4. **Run the Bot**
   ```bash
   node index.js
   ```

## Features

- **AI Chat**: The bot can have intelligent conversations using Gemini AI
- **Autonomous Behavior**: Explores, gathers resources, and helps players automatically
- **Combat System**: Defends itself and can be set to different combat modes
- **Anti-AFK**: Prevents being kicked for inactivity
- **Command System**: Responds to various commands like `!help`, `!follow`, `!status`

## Commands

Type `!help` in chat to see all available commands.

Some popular commands:
- `!follow <playername>` - Follow a specific player
- `!come` - Come to your location  
- `!status` - Show bot status
- `!auto on/off` - Toggle autonomous behavior
- `!chat <message>` - Chat with the AI directly

## Troubleshooting

If the bot says "AI features are currently disabled":
1. Make sure you added your API key to the `.env` file
2. Check that your API key is valid
3. Restart the bot

## Security Notes

- Never share your API key
- The `.env` file is ignored by git to keep your key safe
- Keep your API key secure and don't commit it to version control
