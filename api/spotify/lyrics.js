import dotenv from 'dotenv';
dotenv.config();
import { fetchLyricsWithSource } from '../../src/lyrics.js';
import { readSession } from '../../src/session.js';

export default async function handler(req, res) {
  const trackId = req.query.trackId || '';
  const title = req.query.title || '';
  const artist = req.query.artist || '';
  const durationMs = parseInt(req.query.durationMs || '180000', 10);

  if (!title) {
    res.status(400).json({ error: 'Title is required' });
    return;
  }

  let spotifyToken = req.headers.authorization || '';
  if (!spotifyToken) {
    const { data } = await readSession(req);
    if (data?.spotifyAccessToken) {
      spotifyToken = data.spotifyAccessToken;
    }
  }

  const result = await fetchLyricsWithSource(
    {
      id: trackId,
      title,
      artist,
      durationMs,
    },
    spotifyToken
  );

  res.status(200).json(result);
}
