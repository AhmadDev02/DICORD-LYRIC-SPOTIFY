import dotenv from 'dotenv';
dotenv.config();
import { destroySession, readSession, sanitizeSessionForClient } from '../../src/session.js';

export default async function handler(req, res) {
  if (req.method === 'DELETE') {
    await destroySession(req, res);
    res.status(200).json({ ok: true });
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { data, storage, error } = await readSession(req);
  if (error) {
    res.status(503).json({
      error: 'Gagal terhubung ke server session Redis.',
      storageBackend: storage.backend,
      redisConfigured: storage.backend === 'upstash-redis',
    });
    return;
  }

  res.status(200).json(sanitizeSessionForClient(data, storage));
}
