import dotenv from 'dotenv';
dotenv.config();
import { fetchLyricsWithSource, getActiveLyricIndex } from '../src/lyrics.js';
import { readSession, writeSession } from '../src/session.js';

const DISCORD_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function refreshSpotifyTokenIfNeeded(sessionData) {
  if (!sessionData?.spotifyRefreshToken) {
    return { accessToken: sessionData?.spotifyAccessToken || '', refreshed: false };
  }

  const expiresAt = Number(sessionData.spotifyExpiresAt || 0);
  if (sessionData.spotifyAccessToken && Date.now() < expiresAt - 60_000) {
    return { accessToken: sessionData.spotifyAccessToken, refreshed: false };
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID || '';
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET || '';
  if (!clientId || !clientSecret) {
    return { accessToken: sessionData.spotifyAccessToken || '', refreshed: false };
  }

  try {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: sessionData.spotifyRefreshToken,
    });

    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      },
      body: body.toString(),
    });

    if (!response.ok) {
      return { accessToken: '', refreshed: true, expired: true };
    }

    const data = await response.json();
    if (data.access_token) {
      return {
        accessToken: data.access_token,
        expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
        refreshToken: data.refresh_token || sessionData.spotifyRefreshToken,
        refreshed: true,
      };
    }
  } catch (e) {}

  return { accessToken: sessionData.spotifyAccessToken || '', refreshed: false };
}

async function fetchSpotifyPlayback(accessToken) {
  if (!accessToken) return null;
  try {
    const fetchStart = Date.now();
    const res = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (res.status === 204 || res.status === 202) {
      return { isPlaying: false, track: null };
    }

    if (res.status === 401 || res.status === 403) {
      return { unauthorized: true, status: res.status };
    }

    if (!res.ok) return null;

    const data = await res.json();
    if (!data || !data.item || !data.is_playing) {
      return { isPlaying: false, track: null };
    }

    const latency = Math.round((Date.now() - fetchStart) / 2);
    const item = data.item;
    const albumImages = item.album?.images || [];
    const albumArtUrl = albumImages[1]?.url || albumImages[0]?.url || null;

    return {
      isPlaying: true,
      source: 'spotify_api',
      progressMs: (data.progress_ms || 0) + latency,
      track: {
        id: item.id,
        title: item.name,
        artist: item.artists ? item.artists.map((a) => a.name).join(', ') : 'Unknown Artist',
        album: item.album?.name || '',
        albumArtUrl,
        durationMs: item.duration_ms || 180000,
      },
    };
  } catch (e) {
    return null;
  }
}

export default async function handler(req, res) {
  const logs = [];
  const { sessionId, data: sessionData, storage } = await readSession(req);

  if (storage.backend === 'unconfigured') {
    res.status(503).json({
      error: 'Upstash Redis belum dikonfigurasi pada Vercel Environment Variables.',
      logs: ['[ERROR] Upstash Redis belum dikonfigurasi.'],
    });
    return;
  }

  const token = sessionData?.discordToken || '';
  if (!token) {
    res.status(401).json({
      error: 'Sesi Discord tidak ditemukan. Silakan hubungkan token Discord Anda.',
      logs: ['[ERROR] Belum ada sesi Discord aktif di server.'],
    });
    return;
  }

  const offsetQuery = req.query?.offset;
  const offsetMs = Number.isFinite(parseInt(offsetQuery, 10))
    ? parseInt(offsetQuery, 10)
    : Number(sessionData.offsetMs || 0);

  const shouldPushDiscord = req.query?.dryRun !== '1';

  try {
    const headers = {
      Authorization: token,
      'User-Agent': DISCORD_UA,
    };

    const meRes = await fetch('https://discord.com/api/v9/users/@me', { headers });
    if (!meRes.ok) {
      logs.push(`[ERROR] Token Discord ditolak (HTTP ${meRes.status}).`);
      res.status(401).json({ error: 'Token Discord tidak valid atau kadaluarsa.', logs });
      return;
    }

    const meData = await meRes.json();
    const userId = meData.id;
    const username = meData.username;

    let activities = [];
    let userStatus = sessionData.discordUser?.status || 'online';

    const profileRes = await fetch(`https://discord.com/api/v9/users/${userId}/profile`, { headers });
    if (profileRes.ok) {
      const data = await profileRes.json();
      activities = data.activities || data.user_profile?.activities || (data.user && data.user.activities) || [];
      userStatus = data.user_profile?.status || data.status || 'online';
    }

    let nextSession = { ...sessionData };
    let sessionDirty = false;

    if (nextSession.discordUser?.status !== userStatus) {
      nextSession.discordUser = {
        ...(nextSession.discordUser || { id: userId, username }),
        status: userStatus,
      };
      sessionDirty = true;
    }

    if (userStatus === 'invisible' || userStatus === 'offline') {
      if (sessionDirty) {
        await writeSession(req, res, nextSession, sessionId);
      }
      logs.push('[STATUS RULE] Status Discord Anda Invisible/Offline. Sync lirik dijeda otomatis.');
      res.status(200).json({
        username,
        userId,
        isPlaying: false,
        isInvisible: true,
        userStatus,
        track: null,
        lyricsSource: 'none',
        lyricsLines: [],
        activeLineIndex: -1,
        currentLyricLine: null,
        logs,
      });
      return;
    }

    const tokenState = await refreshSpotifyTokenIfNeeded(nextSession);
    if (tokenState.refreshed) {
      if (tokenState.expired) {
        delete nextSession.spotifyAccessToken;
      } else {
        nextSession.spotifyAccessToken = tokenState.accessToken;
        nextSession.spotifyExpiresAt = tokenState.expiresAt;
        nextSession.spotifyRefreshToken = tokenState.refreshToken;
      }
      sessionDirty = true;
    }

    let playback = null;
    if (tokenState.accessToken) {
      const spotifyResult = await fetchSpotifyPlayback(tokenState.accessToken);
      if (spotifyResult?.isPlaying && spotifyResult.track) {
        playback = spotifyResult;
      }
    }

    if (!playback) {
      const spotifyAct = activities.find(
        (a) => a.name === 'Spotify' || a.type === 2 || (a.party && a.party.id && a.party.id.startsWith('spotify:'))
      );

      if (spotifyAct && spotifyAct.details) {
        const startTime = spotifyAct.timestamps ? spotifyAct.timestamps.start : Date.now();
        const endTime = spotifyAct.timestamps ? spotifyAct.timestamps.end : null;
        const durationMs = endTime && startTime ? endTime - startTime : 180000;
        const progressMs = Math.max(0, Date.now() - startTime);

        playback = {
          isPlaying: true,
          source: 'discord_presence',
          progressMs,
          track: {
            id: spotifyAct.sync_id || `${spotifyAct.details}-${spotifyAct.state}`,
            title: spotifyAct.details,
            artist: spotifyAct.state || 'Unknown Artist',
            album: spotifyAct.assets ? spotifyAct.assets.large_text : '',
            albumArtUrl: null,
            durationMs,
          },
        };
      }
    }

    if (!playback || !playback.isPlaying || !playback.track) {
      if (sessionDirty) {
        await writeSession(req, res, nextSession, sessionId);
      }
      res.status(200).json({
        username,
        userId,
        isPlaying: false,
        isInvisible: false,
        userStatus,
        track: null,
        lyricsSource: 'none',
        lyricsLines: [],
        activeLineIndex: -1,
        currentLyricLine: null,
        logs,
      });
      return;
    }

    const track = playback.track;
    const lyricsResult = await fetchLyricsWithSource(track, tokenState.accessToken || '');
    const lines = lyricsResult?.lines || [];
    const activeLineIndex = getActiveLyricIndex(lines, playback.progressMs, offsetMs);
    const activeLine = activeLineIndex >= 0 ? lines[activeLineIndex] : null;

    const formattedStatus = activeLine
      ? `🎵 | ${activeLine.text}`.substring(0, 128)
      : `🎵 ${track.title} - ${track.artist}`.substring(0, 128);

    let discordUpdated = false;
    if (shouldPushDiscord && nextSession.lastSentStatus !== formattedStatus) {
      const patchRes = await fetch('https://discord.com/api/v9/users/@me/settings', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          custom_status: { text: formattedStatus },
        }),
      });

      if (patchRes.ok) {
        discordUpdated = true;
        nextSession.lastSentStatus = formattedStatus;
        sessionDirty = true;
        logs.push(`[STATUS] Diperbarui: "${formattedStatus}"`);
      } else {
        logs.push(`[ERROR] Gagal memperbarui status Discord (HTTP ${patchRes.status})`);
      }
    }

    if (sessionDirty) {
      await writeSession(req, res, nextSession, sessionId);
    }

    res.status(200).json({
      username,
      userId,
      isPlaying: true,
      isInvisible: false,
      userStatus,
      playbackSource: playback.source,
      track: {
        ...track,
        progressMs: playback.progressMs,
      },
      lyricsSource: lyricsResult?.source || 'none',
      lyricsLines: lines,
      activeLineIndex,
      currentLyricLine: formattedStatus,
      discordUpdated,
      logs,
    });
  } catch (err) {
    logs.push(`[ERROR] ${err.message}`);
    res.status(500).json({ error: err.message, logs });
  }
}
