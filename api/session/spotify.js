import dotenv from 'dotenv';
dotenv.config();
import { destroySession, readSession, sanitizeSessionForClient, writeSession } from '../../src/session.js';

export default async function handler(req, res) {
  if (req.method !== 'DELETE') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { sessionId, data, storage } = await readSession(req);
  if (!data) {
    res.status(200).json({ ok: true, session: sanitizeSessionForClient(null, storage) });
    return;
  }

  const nextData = { ...data };
  delete nextData.spotifyAccessToken;
  delete nextData.spotifyRefreshToken;
  delete nextData.spotifyExpiresAt;
  delete nextData.spotifyUser;

  const hasDiscord = Boolean(nextData.discordToken);
  if (!hasDiscord) {
    await destroySession(req, res);
    res.status(200).json({ ok: true, session: sanitizeSessionForClient(null, storage) });
    return;
  }

  const saved = await writeSession(req, res, nextData, sessionId);
  res.status(200).json({ ok: true, session: sanitizeSessionForClient(saved.data, saved.storage) });
}
