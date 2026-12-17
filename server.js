import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

import sessionHandler from './api/session/index.js';
import sessionDiscordHandler from './api/session/discord.js';
import sessionSpotifyHandler from './api/session/spotify.js';
import sessionPreferencesHandler from './api/session/preferences.js';
import spotifyLoginHandler from './api/spotify/login.js';
import spotifyCallbackHandler from './api/spotify/callback.js';
import spotifyLyricsHandler from './api/spotify/lyrics.js';
import syncHandler from './api/sync.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = parseInt(process.env.WEB_PORT || '3000', 10);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.all('/api/session', sessionHandler);
app.all('/api/session/discord', sessionDiscordHandler);
app.all('/api/session/spotify', sessionSpotifyHandler);
app.all('/api/session/preferences', sessionPreferencesHandler);
app.all('/api/spotify/login', spotifyLoginHandler);
app.all('/api/spotify/callback', spotifyCallbackHandler);
app.all('/api/spotify/lyrics', spotifyLyricsHandler);
app.all('/api/sync', syncHandler);

app.listen(port, () => {
  console.log(`[WEB SERVER] LyricStatus berjalan di http://localhost:${port}`);
});
