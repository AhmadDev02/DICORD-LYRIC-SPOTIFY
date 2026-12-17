import dotenv from 'dotenv';
dotenv.config();
import {
  destroySession,
  parseJsonBody,
  readSession,
  sanitizeSessionForClient,
  writeSession,
} from '../../src/session.js';
import { removeGatewayClient } from '../../src/discord.js';

const DISCORD_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

export default async function handler(req, res) {
  if (req.method === 'DELETE') {
    const { sessionId, data, storage } = await readSession(req);
    removeGatewayClient(sessionId);
    if (!data) {
      res.status(200).json({ ok: true, session: sanitizeSessionForClient(null, storage) });
      return;
    }

    const nextData = { ...data };
    delete nextData.discordToken;
    delete nextData.discordUser;
    delete nextData.lastSentStatus;
    nextData.autoSync = false;

    const hasSpotify = Boolean(nextData.spotifyAccessToken || nextData.spotifyRefreshToken);
    if (!hasSpotify) {
      await destroySession(req, res);
      res.status(200).json({ ok: true, session: sanitizeSessionForClient(null, storage) });
      return;
    }

    const saved = await writeSession(req, res, nextData, sessionId);
    res.status(200).json({ ok: true, session: sanitizeSessionForClient(saved.data, saved.storage) });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = await parseJsonBody(req);
  const rawToken = typeof body.token === 'string' ? body.token.trim().replace(/^"(.*)"$/, '$1') : '';
  if (!rawToken || rawToken.length < 20) {
    res.status(400).json({ ok: false, error: 'Format Discord User Token tidak valid.' });
    return;
  }

  const { sessionId, data: existingData, storage } = await readSession(req);
  if (storage.backend === 'unconfigured') {
    res.status(503).json({
      ok: false,
      error: 'Upstash Redis belum dikonfigurasi pada Vercel Environment Variables.',
    });
    return;
  }

  try {
    const headers = {
      Authorization: rawToken,
      'User-Agent': DISCORD_UA,
    };

    const meRes = await fetch('https://discord.com/api/v9/users/@me', { headers });
    if (!meRes.ok) {
      res.status(401).json({
        ok: false,
        error: `Discord menolak token ini (HTTP ${meRes.status}). Periksa kembali token Anda.`,
      });
      return;
    }

    const meData = await meRes.json();
    let userStatus = 'online';
    try {
      const profileRes = await fetch(`https://discord.com/api/v9/users/${meData.id}/profile`, { headers });
      if (profileRes.ok) {
        const profileData = await profileRes.json();
        userStatus = profileData.user_profile?.status || profileData.status || 'online';
      }
    } catch (e) {}

    const avatarUrl = meData.avatar
      ? `https://cdn.discordapp.com/avatars/${meData.id}/${meData.avatar}.png?size=96`
      : null;

    const nextData = {
      ...(existingData || {}),
      discordToken: rawToken,
      discordUser: {
        id: meData.id,
        username: meData.username,
        globalName: meData.global_name || meData.username,
        avatarUrl,
        status: userStatus,
      },
    };

    const saved = await writeSession(req, res, nextData, sessionId);
    res.status(200).json({
      ok: true,
      session: sanitizeSessionForClient(saved.data, saved.storage),
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: `Gagal memverifikasi token Discord: ${err.message}`,
    });
  }
}
