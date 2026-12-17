import crypto from 'crypto';

const COOKIE_NAME = 'ls_sid';
const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days
const LYRICS_TTL_SEC = 60 * 15; // 15 minutes
const REDIS_PREFIX = 'ls:sess:';
const LYRICS_PREFIX = 'ls:lyrics:';

if (!globalThis.__lsDevSessions) {
  globalThis.__lsDevSessions = new Map();
}
if (!globalThis.__lsDevLyricsCache) {
  globalThis.__lsDevLyricsCache = new Map();
}

function getRedisCredentials() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  return { url, token, configured: Boolean(url && token) };
}

export function getStorageInfo() {
  const { configured } = getRedisCredentials();
  if (configured) {
    return { backend: 'upstash-redis', configured: true, encryptedAtRest: Boolean(process.env.SESSION_SECRET) };
  }
  if (process.env.VERCEL) {
    return { backend: 'unconfigured', configured: false, encryptedAtRest: false };
  }
  return { backend: 'local-memory', configured: true, encryptedAtRest: false };
}

async function upstashCommand(args) {
  const { url, token, configured } = getRedisCredentials();
  if (!configured) {
    throw new Error('Upstash Redis is not configured');
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Upstash Redis HTTP ${res.status}: ${text || res.statusText}`);
  }

  const json = await res.json();
  if (json.error) {
    throw new Error(`Upstash Redis error: ${json.error}`);
  }
  return json.result;
}

function getEncryptionKey() {
  const secret = process.env.SESSION_SECRET || '';
  if (!secret) return null;
  return crypto.createHash('sha256').update(secret).digest();
}

function serializePayload(obj) {
  const json = JSON.stringify(obj);
  const key = getEncryptionKey();
  if (!key) return json;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  });
}

function deserializePayload(raw) {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && parsed.v === 1 && parsed.iv && parsed.tag && parsed.data) {
      const key = getEncryptionKey();
      if (!key) return null;
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parsed.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(parsed.data, 'base64')),
        decipher.final(),
      ]);
      return JSON.parse(decrypted.toString('utf8'));
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const cookies = {};
  if (!header) return cookies;

  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch (e) {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function getSessionIdFromReq(req) {
  const cookies = parseCookies(req);
  const sid = cookies[COOKIE_NAME] || '';
  if (!/^[a-f0-9]{32,128}$/i.test(sid)) return '';
  return sid;
}

function isSecureRequest(req) {
  const proto = req.headers?.['x-forwarded-proto'];
  if (proto) return proto.includes('https');
  return Boolean(req.socket?.encrypted);
}

function appendSetCookie(res, cookieStr) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [existing, cookieStr]);
  }
}

export function setSessionCookie(req, res, sessionId) {
  const parts = [
    `${COOKIE_NAME}=${sessionId}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SEC}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  appendSetCookie(res, parts.join('; '));
}

export function clearSessionCookie(req, res) {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  appendSetCookie(res, parts.join('; '));
}

export function createSessionId() {
  return crypto.randomBytes(32).toString('hex');
}

export async function readSession(req) {
  const storage = getStorageInfo();
  const sessionId = getSessionIdFromReq(req);

  if (!sessionId || storage.backend === 'unconfigured') {
    return { sessionId: sessionId || '', data: null, storage };
  }

  if (storage.backend === 'upstash-redis') {
    try {
      const raw = await upstashCommand(['GET', `${REDIS_PREFIX}${sessionId}`]);
      const data = deserializePayload(raw);
      return { sessionId, data, storage };
    } catch (err) {
      return { sessionId, data: null, storage, error: err.message };
    }
  }

  const entry = globalThis.__lsDevSessions.get(sessionId);
  if (!entry) return { sessionId, data: null, storage };
  if (entry.expiresAt < Date.now()) {
    globalThis.__lsDevSessions.delete(sessionId);
    return { sessionId, data: null, storage };
  }
  return { sessionId, data: entry.data, storage };
}

export async function writeSession(req, res, nextData, existingSessionId = '') {
  const storage = getStorageInfo();
  if (storage.backend === 'unconfigured') {
    throw new Error('Upstash Redis belum dikonfigurasi pada Environment Variables Vercel.');
  }

  const sessionId = existingSessionId || getSessionIdFromReq(req) || createSessionId();
  const payload = {
    ...nextData,
    updatedAt: Date.now(),
  };

  if (storage.backend === 'upstash-redis') {
    const serialized = serializePayload(payload);
    await upstashCommand(['SETEX', `${REDIS_PREFIX}${sessionId}`, String(SESSION_TTL_SEC), serialized]);
  } else {
    globalThis.__lsDevSessions.set(sessionId, {
      data: payload,
      expiresAt: Date.now() + SESSION_TTL_SEC * 1000,
    });
  }

  setSessionCookie(req, res, sessionId);
  return { sessionId, data: payload, storage };
}

export async function destroySession(req, res) {
  const storage = getStorageInfo();
  const sessionId = getSessionIdFromReq(req);

  if (sessionId) {
    if (storage.backend === 'upstash-redis') {
      try {
        await upstashCommand(['DEL', `${REDIS_PREFIX}${sessionId}`]);
      } catch (e) {}
    } else {
      globalThis.__lsDevSessions.delete(sessionId);
    }
  }

  clearSessionCookie(req, res);
}

export function sanitizeSessionForClient(sessionData, storage) {
  const data = sessionData || {};
  const discordConnected = Boolean(data.discordToken);
  const spotifyConnected = Boolean(data.spotifyAccessToken || data.spotifyRefreshToken);

  return {
    authenticated: discordConnected || spotifyConnected,
    storageBackend: storage.backend,
    redisConfigured: storage.backend === 'upstash-redis',
    encryptedAtRest: storage.encryptedAtRest,
    discord: {
      connected: discordConnected,
      username: data.discordUser?.username || null,
      globalName: data.discordUser?.globalName || null,
      userId: data.discordUser?.id || null,
      avatarUrl: data.discordUser?.avatarUrl || null,
      status: data.discordUser?.status || 'online',
    },
    spotify: {
      connected: spotifyConnected,
      displayName: data.spotifyUser?.displayName || null,
      warning: data.spotifyUser?.warning || null,
    },
    preferences: {
      offsetMs: Number.isFinite(Number(data.offsetMs)) ? Number(data.offsetMs) : 0,
      autoSync: Boolean(data.autoSync),
    },
  };
}

export async function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch (e) {
      return {};
    }
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch (e) {
    return {};
  }
}

export async function getCachedLyrics(cacheKey) {
  if (!cacheKey) return undefined;
  const storage = getStorageInfo();

  if (storage.backend === 'upstash-redis') {
    try {
      const raw = await upstashCommand(['GET', `${LYRICS_PREFIX}${cacheKey}`]);
      if (!raw) return undefined;
      return JSON.parse(raw);
    } catch (e) {
      return undefined;
    }
  }

  const hit = globalThis.__lsDevLyricsCache.get(cacheKey);
  if (!hit) return undefined;
  if (hit.expiresAt < Date.now()) {
    globalThis.__lsDevLyricsCache.delete(cacheKey);
    return undefined;
  }
  return hit.value;
}

export async function setCachedLyrics(cacheKey, value) {
  if (!cacheKey) return;
  const storage = getStorageInfo();

  if (storage.backend === 'upstash-redis') {
    try {
      await upstashCommand(['SETEX', `${LYRICS_PREFIX}${cacheKey}`, String(LYRICS_TTL_SEC), JSON.stringify(value)]);
      return;
    } catch (e) {}
  }

  globalThis.__lsDevLyricsCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + LYRICS_TTL_SEC * 1000,
  });
}
