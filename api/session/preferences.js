import dotenv from 'dotenv';
dotenv.config();
import { parseJsonBody, readSession, sanitizeSessionForClient, writeSession } from '../../src/session.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { sessionId, data, storage } = await readSession(req);
  if (storage.backend === 'unconfigured') {
    res.status(503).json({ error: 'Upstash Redis belum dikonfigurasi.' });
    return;
  }

  const body = await parseJsonBody(req);
  const nextData = { ...(data || {}) };

  if (body.offsetMs !== undefined) {
    const parsed = parseInt(body.offsetMs, 10);
    nextData.offsetMs = Number.isFinite(parsed) ? Math.max(-10000, Math.min(10000, parsed)) : 0;
  }

  if (typeof body.autoSync === 'boolean') {
    if (body.autoSync && !nextData.discordToken) {
      res.status(400).json({ error: 'Hubungkan Discord terlebih dahulu sebelum mengaktifkan Auto Sync.' });
      return;
    }
    nextData.autoSync = body.autoSync;
  }

  const saved = await writeSession(req, res, nextData, sessionId);
  res.status(200).json({
    ok: true,
    session: sanitizeSessionForClient(saved.data, saved.storage),
  });
}
