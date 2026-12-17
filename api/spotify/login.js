import crypto from 'crypto';
import dotenv from 'dotenv';
dotenv.config();
import { readSession, writeSession } from '../../src/session.js';

export default async function handler(req, res) {
  const clientId = process.env.SPOTIFY_CLIENT_ID || '';

  if (!clientId) {
    res.status(500).send('<h1>Configuration Error</h1><p>SPOTIFY_CLIENT_ID is missing in environment variables (.env or Vercel Settings).</p>');
    return;
  }

  const host = req.headers.host || 'localhost:8888';
  const protocol = req.headers['x-forwarded-proto'] || (host.includes('localhost') || host.includes('127.0.0.1') ? 'http' : 'https');
  const redirectUri = process.env.SPOTIFY_REDIRECT_URI || `${protocol}://${host}/api/spotify/callback`;
  const scope = 'user-read-currently-playing user-read-playback-state user-read-email';
  const oauthState = crypto.randomBytes(16).toString('hex');

  const { sessionId, data, storage } = await readSession(req);
  if (storage.backend === 'unconfigured') {
    res.status(503).send('<h1>Redis Belum Dikonfigurasi</h1><p>Tambahkan UPSTASH_REDIS_REST_URL dan UPSTASH_REDIS_REST_TOKEN di Vercel Environment Variables terlebih dahulu.</p>');
    return;
  }

  await writeSession(
    req,
    res,
    {
      ...(data || {}),
      spotifyOAuthState: oauthState,
    },
    sessionId
  );

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: scope,
    redirect_uri: redirectUri,
    state: oauthState,
  });

  res.redirect(`https://accounts.spotify.com/authorize?${params.toString()}`);
}
