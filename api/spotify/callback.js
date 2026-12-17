import dotenv from 'dotenv';
dotenv.config();
import { readSession, writeSession } from '../../src/session.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderStatusPage(title, message, isError = false) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} - LyricStatus</title>
  <style>
    body {
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      background: #0E1114;
      color: #F3F5F7;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      padding: 1.5rem;
    }
    .panel {
      background: #161A1F;
      border: 1px solid #262C34;
      border-radius: 16px;
      padding: 2rem;
      max-width: 420px;
      width: 100%;
    }
    h1 {
      font-size: 1.25rem;
      margin: 0 0 0.75rem;
      color: ${isError ? '#F87171' : '#1ED760'};
    }
    p {
      color: #A4AEB8;
      font-size: 0.95rem;
      line-height: 1.5;
      margin: 0 0 1.5rem;
    }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0 1.25rem;
      border-radius: 10px;
      background: #1ED760;
      color: #07170D;
      font-weight: 700;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <main class="panel">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <a href="/">Kembali ke Dashboard</a>
  </main>
</body>
</html>`;
}

export default async function handler(req, res) {
  const oauthError = req.query.error;
  if (oauthError) {
    res.redirect(`/?spotify_error=${encodeURIComponent(String(oauthError))}`);
    return;
  }

  const code = req.query.code;
  const returnedState = req.query.state ? String(req.query.state) : '';
  if (!code) {
    res.status(400).send(renderStatusPage('Otorisasi Dibatalkan', 'Kode otorisasi Spotify tidak ditemukan.', true));
    return;
  }

  const { sessionId, data: existingSession, storage } = await readSession(req);
  if (storage.backend === 'unconfigured') {
    res.status(503).send(renderStatusPage('Redis Belum Dikonfigurasi', 'Tambahkan UPSTASH_REDIS_REST_URL dan UPSTASH_REDIS_REST_TOKEN di Vercel Environment Variables.', true));
    return;
  }

  if (existingSession?.spotifyOAuthState && returnedState !== existingSession.spotifyOAuthState) {
    res.status(403).send(renderStatusPage('Sesi Tidak Cocok', 'State OAuth tidak valid atau sudah kadaluarsa. Silakan ulangi login Spotify.', true));
    return;
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID || '';
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET || '';
  const host = req.headers.host || 'localhost:8888';
  const protocol = req.headers['x-forwarded-proto'] || (host.includes('localhost') || host.includes('127.0.0.1') ? 'http' : 'https');
  const redirectUri = process.env.SPOTIFY_REDIRECT_URI || `${protocol}://${host}/api/spotify/callback`;

  try {
    const body = new URLSearchParams({
      code: code.toString(),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });

    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      },
      body: body.toString(),
    });

    const data = await response.json();
    if (!data.access_token) {
      res.status(400).send(renderStatusPage('OAuth Gagal', data.error_description || data.error || 'Gagal menukar kode OAuth Spotify.', true));
      return;
    }

    let displayName = 'Spotify User';
    let spotifyWarning = null;
    try {
      const userRes = await fetch('https://api.spotify.com/v1/me', {
        headers: { Authorization: `Bearer ${data.access_token}` },
      });
      if (userRes.ok) {
        const userData = await userRes.json();
        displayName = userData.display_name || userData.email || displayName;
      } else if (userRes.status === 403) {
        spotifyWarning =
          'Spotify API membalas HTTP 403. Pastikan email akun Spotify Anda sudah ditambahkan di menu Users and Access pada Spotify Developer Dashboard.';
      } else {
        spotifyWarning = `Spotify API profil membalas HTTP ${userRes.status}.`;
      }
    } catch (e) {}

    const nextSession = {
      ...(existingSession || {}),
      spotifyAccessToken: data.access_token,
      spotifyRefreshToken: data.refresh_token || existingSession?.spotifyRefreshToken || null,
      spotifyExpiresAt: Date.now() + (data.expires_in || 3600) * 1000,
      spotifyUser: {
        displayName,
        warning: spotifyWarning,
      },
    };
    delete nextSession.spotifyOAuthState;

    await writeSession(req, res, nextSession, sessionId);
    res.redirect('/?spotify_connected=1');
  } catch (err) {
    res.status(500).send(renderStatusPage('Server Error', err.message, true));
  }
}
