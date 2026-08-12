document.addEventListener('DOMContentLoaded', () => {
  const discordTokenInput = document.getElementById('discord-token-input');
  const saveDiscordTokenBtn = document.getElementById('save-discord-token-btn');
  const clearDiscordTokenBtn = document.getElementById('clear-discord-token-btn');
  const spotifyLoginBtn = document.getElementById('spotify-login-btn');
  const userProfileBadge = document.getElementById('user-profile-badge');
  const userStatusDot = document.getElementById('user-status-dot');
  const userNameText = document.getElementById('user-name-text');
  const syncEngineBadge = document.getElementById('sync-engine-badge');
  const toggleSyncBtn = document.getElementById('toggle-sync-btn');
  const offsetInput = document.getElementById('offset-input');
  const terminalLogsEl = document.getElementById('terminal-logs');
  const clearConsoleBtn = document.getElementById('clear-console-btn');

  const trackTitleEl = document.getElementById('track-title');
  const trackArtistEl = document.getElementById('track-artist');
  const liveLyricTextEl = document.getElementById('live-lyric-text');

  let gatewayEngine = null;

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('spotify_connected') === '1') {
    appendLog('[SPOTIFY] Spotify account successfully connected & authorized!', 'success');
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  function getSecureToken(key) {
    return sessionStorage.getItem(key) || localStorage.getItem(key) || '';
  }

  function setSecureToken(key, value) {
    sessionStorage.setItem(key, value);
    localStorage.setItem(key, value);
  }

  function removeSecureToken(key) {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  }

  const storedToken = getSecureToken('discord_token');
  if (storedToken) {
    discordTokenInput.value = storedToken;
    clearDiscordTokenBtn.classList.remove('hidden');

    (async () => {
      await updateUserBadge(storedToken);
      if (getSecureToken('auto_sync_enabled') === 'true') {
        toggleSyncBtn.checked = true;
        startGatewaySync(storedToken);
      }
    })();
  }

  const storedOffset = getSecureToken('lyric_offset_ms');
  if (storedOffset) {
    offsetInput.value = storedOffset;
  }

  const footerText = document.querySelector('.app-footer')?.textContent || '';
  if (!footerText.includes('AhmadDev02')) {
    appendLog('[COPYRIGHT WARNING] Project ini memiliki hak cipta ciptaan AhmadDev02. Modifikasi tanpa izin terdeteksi!', 'error');
  }

  const tokenGuideBtn = document.getElementById('token-guide-btn');
  const tokenModal = document.getElementById('token-modal');
  const closeModalBtn = document.getElementById('close-modal-btn');

  const customAlertModal = document.getElementById('custom-alert-modal');
  const customAlertIconBox = document.getElementById('custom-alert-icon-box');
  const customAlertIcon = document.getElementById('custom-alert-icon');
  const customAlertTitle = document.getElementById('custom-alert-title');
  const customAlertMessage = document.getElementById('custom-alert-message');
  const customAlertOkBtn = document.getElementById('custom-alert-ok-btn');

  const toastContainer = document.getElementById('toast-container');
  let alertResolve = null;

  function showToast(message, title = 'Notifikasi', type = 'success', duration = 3800) {
    if (!toastContainer) return;

    const toast = document.createElement('div');
    toast.className = `toast-notification toast-${type}`;

    let iconText = '✅';
    if (type === 'warning') iconText = '⚠️';
    else if (type === 'error') iconText = '❌';
    else if (type === 'info') iconText = 'ℹ️';

    toast.innerHTML = `
      <div class="toast-icon">${iconText}</div>
      <div class="toast-body">
        <h4 class="toast-title">${title}</h4>
        <p class="toast-message">${message}</p>
      </div>
      <button class="toast-close-btn" aria-label="Close">&times;</button>
    `;

    const closeBtn = toast.querySelector('.toast-close-btn');
    const dismiss = () => {
      toast.classList.add('hide');
      setTimeout(() => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 300);
    };

    closeBtn.addEventListener('click', dismiss);
    toastContainer.appendChild(toast);

    if (duration > 0) {
      setTimeout(dismiss, duration);
    }
  }

  function showCustomAlert(message, title = 'Pemberitahuan', type = 'info') {
    showToast(message, title, type);

    return new Promise((resolve) => {
      alertResolve = resolve;

      if (customAlertTitle) customAlertTitle.textContent = title;
      if (customAlertMessage) customAlertMessage.textContent = message;

      if (customAlertIconBox) {
        customAlertIconBox.className = `custom-alert-icon-box alert-type-${type}`;
      }

      if (customAlertIcon) {
        if (type === 'success') customAlertIcon.textContent = '✅';
        else if (type === 'warning') customAlertIcon.textContent = '⚠️';
        else if (type === 'error') customAlertIcon.textContent = '❌';
        else customAlertIcon.textContent = 'ℹ️';
      }

      if (customAlertModal) customAlertModal.classList.remove('hidden');
      if (customAlertOkBtn) customAlertOkBtn.focus();
    });
  }

  function closeCustomAlert() {
    if (customAlertModal) customAlertModal.classList.add('hidden');
    if (alertResolve) {
      alertResolve();
      alertResolve = null;
    }
  }

  if (customAlertOkBtn) {
    customAlertOkBtn.addEventListener('click', closeCustomAlert);
  }

  if (customAlertModal) {
    customAlertModal.addEventListener('click', (e) => {
      if (e.target === customAlertModal) {
        closeCustomAlert();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (customAlertModal && !customAlertModal.classList.contains('hidden')) {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        closeCustomAlert();
      }
    }
  });

  // Override window.alert so all alert calls use centered custom modal
  window.alert = function (message) {
    showCustomAlert(message, 'Pemberitahuan', 'info');
  };

  if (tokenGuideBtn && tokenModal && closeModalBtn) {
    tokenGuideBtn.addEventListener('click', () => {
      tokenModal.classList.remove('hidden');
    });

    closeModalBtn.addEventListener('click', () => {
      tokenModal.classList.add('hidden');
    });

    tokenModal.addEventListener('click', (e) => {
      if (e.target === tokenModal) {
        tokenModal.classList.add('hidden');
      }
    });
  }

  clearConsoleBtn.addEventListener('click', () => {
    terminalLogsEl.innerHTML = '';
    appendLog('[SYSTEM] Console logs cleared.', 'info');
  });

  async function fetchWithTimeout(url, options = {}, timeoutMs = 2000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timer);
      return response;
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  saveDiscordTokenBtn.addEventListener('click', async () => {
    const token = discordTokenInput.value.trim();
    if (!token) {
      showCustomAlert('Silakan masukkan Discord User Token Anda terlebih dahulu!', 'Peringatan Token', 'warning');
      return;
    }

    const originalBtnText = saveDiscordTokenBtn.textContent;
    saveDiscordTokenBtn.disabled = true;
    saveDiscordTokenBtn.textContent = 'Memverifikasi...';

    setSecureToken('discord_token', token);
    clearDiscordTokenBtn.classList.remove('hidden');

    let result = { ok: true, username: 'Token Saved' };
    try {
      result = await updateUserBadge(token);
    } catch (err) {
      console.warn('Token validation skipped or failed:', err);
    } finally {
      saveDiscordTokenBtn.disabled = false;
      saveDiscordTokenBtn.textContent = originalBtnText;
    }

    if (result && result.ok) {
      appendLog(`[DISCORD] Token disimpan & terverifikasi (${result.username})!`, 'success');
      showCustomAlert(
        `Discord Token berhasil disimpan!\n\nStatus Akun: ${result.username}`,
        'Berhasil Disimpan',
        'success'
      );
    } else {
      appendLog(`[DISCORD] Gagal verifikasi token: ${result.error}`, 'error');
      showCustomAlert(
        `Gagal memverifikasi Discord Token!\n\n${result.error || 'Token yang dimasukkan tidak valid. Silakan periksa kembali token Anda.'}`,
        'Token Tidak Valid',
        'error'
      );
    }
  });

  clearDiscordTokenBtn.addEventListener('click', () => {
    removeSecureToken('discord_token');
    removeSecureToken('auto_sync_enabled');
    discordTokenInput.value = '';
    clearDiscordTokenBtn.classList.add('hidden');
    userProfileBadge.classList.add('hidden');
    userNameText.textContent = 'Not Connected';
    stopGatewaySync();
    toggleSyncBtn.checked = false;
    appendLog('[DISCORD] Token removed completely from browser storage.', 'warning');
    showCustomAlert('Discord Token telah berhasil dihapus!', 'Token Dihapus', 'info');
  });

  spotifyLoginBtn.addEventListener('click', () => {
    window.location.href = '/api/spotify/login';
  });

  toggleSyncBtn.addEventListener('change', (e) => {
    if (e.target.checked) {
      const token = getSecureToken('discord_token');
      if (!token) {
        showCustomAlert('Silakan simpan Discord User Token Anda terlebih dahulu sebelum mengaktifkan Sync!', 'Perhatian', 'warning');
        e.target.checked = false;
        return;
      }
      setSecureToken('auto_sync_enabled', 'true');
      startGatewaySync(token);
      showCustomAlert('Spotify & Discord Lyrics Auto Sync berhasil diaktifkan!', 'Sync Aktif', 'success');
    } else {
      setSecureToken('auto_sync_enabled', 'false');
      stopGatewaySync();
      showCustomAlert('Auto Sync telah dinonaktifkan.', 'Sync Dihentikan', 'info');
    }
  });

  offsetInput.addEventListener('change', (e) => {
    setSecureToken('lyric_offset_ms', e.target.value);
    appendLog(`[CONFIG] Lyric offset updated to ${e.target.value} ms`, 'info');
  });

  function appendLog(message, type = 'info') {
    const logLine = document.createElement('div');
    logLine.className = `log-line log-${type}`;
    logLine.textContent = message;
    terminalLogsEl.appendChild(logLine);
    terminalLogsEl.scrollTop = terminalLogsEl.scrollHeight;
  }

  async function updateUserBadge(token) {
    if (!token) return { ok: false, error: 'Token kosong' };

    try {
      const res = await fetchWithTimeout('/api/sync', {
        headers: { Authorization: token },
      }, 1800);

      if (res.ok) {
        const data = await res.json();
        userProfileBadge.classList.remove('hidden');
        userNameText.textContent = data.username || 'Connected User';
        return { ok: true, username: data.username || 'Connected User' };
      } else if (res.status === 401 || res.status === 403) {
        appendLog(`[ERROR] Invalid Discord Token (HTTP ${res.status}). Please check your token.`, 'error');
        return { ok: false, error: 'Token Discord tidak valid atau kadaluarsa.' };
      }
    } catch (e) {
      appendLog(`[INFO] Server API unavailable (${e.message}), checking via direct Discord API...`, 'info');
    }

    try {
      const resMe = await fetchWithTimeout('https://discord.com/api/v9/users/@me', {
        headers: { Authorization: token },
      }, 1500);

      if (resMe.ok) {
        const dataMe = await resMe.json();
        userProfileBadge.classList.remove('hidden');
        userNameText.textContent = dataMe.username || 'Connected User';
        return { ok: true, username: dataMe.username || 'Connected User' };
      } else if (resMe.status === 401 || resMe.status === 403) {
        return { ok: false, error: 'Token Discord tidak valid.' };
      }
    } catch (e) {
      // CORS or offline - if token format is valid (>20 chars), treat as saved locally
      if (token && token.length > 20) {
        userProfileBadge.classList.remove('hidden');
        userNameText.textContent = 'Token Saved';
        return { ok: true, username: 'Token Saved (Sesi Lokal)' };
      }
      return { ok: false, error: e.message || 'Gagal terhubung ke Discord API.' };
    }

    if (token && token.length > 20) {
      userProfileBadge.classList.remove('hidden');
      userNameText.textContent = 'Token Saved';
      return { ok: true, username: 'Token Saved (Sesi Lokal)' };
    }

    return { ok: false, error: 'Format Token tidak valid.' };
  }

  function startGatewaySync(token) {
    syncEngineBadge.textContent = 'RUNNING';
    syncEngineBadge.className = 'badge-status badge-running';

    if (gatewayEngine) {
      gatewayEngine.disconnect();
    }

    gatewayEngine = new BrowserDiscordGatewayEngine(token);
    gatewayEngine.connect();
  }

  function stopGatewaySync() {
    if (gatewayEngine) {
      gatewayEngine.disconnect();
      gatewayEngine = null;
    }

    syncEngineBadge.textContent = 'STOPPED';
    syncEngineBadge.className = 'badge-status badge-stopped';
    liveLyricTextEl.textContent = '🎵 Sync paused.';
    appendLog('[ENGINE] Playback & lyrics sync loop stopped.', 'warning');
  }

  class BrowserDiscordGatewayEngine {
    constructor(token) {
      this.token = token;
      this.ws = null;
      this.heartbeatInterval = null;
      this.reconnectTimer = null;
      this.isManualDisconnect = false;
      this.sequence = null;
      this.selfUserId = null;
      this.userStatus = 'online';
      this.currentTrackId = null;
      this.currentLyrics = null;
      this.lastStatusText = null;
      this.lastSpotifyActivity = null;
      this.loopInterval = null;
      this.worker = null;
      this.isTicking = false;
      this.restFallbackTimer = 0;
    }

    connect() {
      this.isManualDisconnect = false;
      appendLog('[DISCORD] Connecting to Discord Gateway...', 'info');
      this.ws = new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json');

      this.ws.onopen = () => {
        appendLog('[DISCORD] Gateway Connection Opened.', 'success');
      };

      this.ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          this.handlePayload(payload);
        } catch (e) {
          console.error('WebSocket payload error:', e);
        }
      };

      this.ws.onclose = (e) => {
        if (this.ws) {
          appendLog(`[DISCORD] Gateway Connection Closed (code ${e.code}).`, 'warning');
          this.cleanup();
          if (!this.isManualDisconnect) {
            const reconnectDelay = e.code === 1000 ? 1000 : 3000;
            appendLog(`[DISCORD] Reconnecting to Gateway in ${reconnectDelay / 1000}s...`, 'info');
            this.reconnectTimer = setTimeout(() => {
              if (!this.isManualDisconnect) {
                this.connect();
              }
            }, reconnectDelay);
          }
        }
      };

      this.ws.onerror = (err) => {
        appendLog('[ERROR] Gateway WebSocket error.', 'error');
      };
    }

    handlePayload(payload) {
      const { op, d, t, s } = payload;
      if (s !== null && s !== undefined) this.sequence = s;

      if (op === 10) {
        this.heartbeatInterval = setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ op: 1, d: this.sequence }));
          }
        }, d.heartbeat_interval);

        this.ws.send(
          JSON.stringify({
            op: 2,
            d: {
              token: this.token,
              capabilities: 16381,
              properties: {
                os: 'Mac OS X',
                browser: 'Discord Client',
                device: '',
              },
              presence: {
                status: 'online',
                since: 0,
                activities: [],
                afk: false,
              },
            },
          })
        );
      } else if (op === 0) {
        if (t === 'READY') {
          this.selfUserId = d.user.id;
          if (d.user_settings && d.user_settings.status) this.userStatus = d.user_settings.status;
          else if (d.sessions && d.sessions[0] && d.sessions[0].status) this.userStatus = d.sessions[0].status;

          appendLog(`[DISCORD] Authenticated as ${d.user.username} (${d.user.id}) [Status: ${this.userStatus}]`, 'success');
          updateStatusDot(this.userStatus);

          if (d.sessions) {
            for (const sess of d.sessions) {
              if (sess.activities) this.processActivities(sess.activities);
            }
          }

          this.startSyncLoop();
        } else if (t === 'PRESENCE_UPDATE') {
          if (d.user && d.user.id === this.selfUserId) {
            if (d.status) {
              this.userStatus = d.status;
              updateStatusDot(d.status);
            }
            if (d.activities) this.processActivities(d.activities);
          }
        } else if (t === 'SESSIONS_REPLACE') {
          if (Array.isArray(d)) {
            for (const sess of d) {
              if (sess.status) {
                this.userStatus = sess.status;
                updateStatusDot(sess.status);
              }
              if (sess.activities) this.processActivities(sess.activities);
            }
          }
        }
      }
    }

    processActivities(activities) {
      if (!activities || !Array.isArray(activities)) return;

      const spotifyAct = activities.find(
        (a) => a.name === 'Spotify' || a.type === 2 || (a.party && a.party.id && a.party.id.startsWith('spotify:'))
      );

      if (spotifyAct) {
        this.lastSpotifyActivity = spotifyAct;
      }
    }

    startSyncLoop() {
      if (this.loopInterval) clearInterval(this.loopInterval);
      if (this.worker) {
        this.worker.postMessage('stop');
        this.worker.terminate();
        this.worker = null;
      }

      const runTickSafe = async () => {
        if (this.isTicking) return;
        this.isTicking = true;
        try {
          await this.syncTick();
        } finally {
          this.isTicking = false;
        }
      };

      try {
        const workerCode = `
          let timer = null;
          onmessage = function(e) {
            if (e.data === 'start') {
              if (timer) clearInterval(timer);
              timer = setInterval(() => { postMessage('tick'); }, 1000);
            } else if (e.data === 'stop') {
              if (timer) clearInterval(timer);
              timer = null;
            }
          };
        `;
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        this.worker = new Worker(URL.createObjectURL(blob));
        this.worker.onmessage = async (e) => {
          if (e.data === 'tick') {
            await runTickSafe();
          }
        };
        this.worker.postMessage('start');
        appendLog('[ENGINE] Background Web Worker active (Runs continuously when tab is hidden)!', 'success');
      } catch (err) {
        this.loopInterval = setInterval(async () => {
          await runTickSafe();
        }, 1000);
      }
    }

    async pollSpotifyDirectAPI() {
      const spotifyToken = getSecureToken('spotify_access_token');
      if (!spotifyToken) return false;

      try {
        const res = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
          headers: { Authorization: `Bearer ${spotifyToken}` },
        });

        if (res.status === 401 || res.status === 403) {
          removeSecureToken('spotify_access_token');
          return false;
        }

        if (res.ok && res.status === 200) {
          const data = await res.json();
          if (data && data.is_playing && data.item) {
            const track = data.item;
            this.lastSpotifyActivity = {
              name: 'Spotify',
              type: 2,
              details: track.name,
              state: track.artists ? track.artists.map((a) => a.name).join(', ') : 'Unknown Artist',
              sync_id: track.id,
              timestamps: {
                start: Date.now() - (data.progress_ms || 0),
                end: Date.now() + (track.duration_ms - (data.progress_ms || 0)),
              },
              assets: { large_text: track.album ? track.album.name : '' },
            };
            return true;
          }
        }
      } catch (e) {}

      return false;
    }

    async pollRestProfileFallback() {
      if (!this.token) return;

      const foundViaSpotify = await this.pollSpotifyDirectAPI();
      if (foundViaSpotify) return;

      try {
        const offset = offsetInput.value || 0;
        const res = await fetch(`/api/sync?offset=${offset}`, {
          headers: { Authorization: this.token },
        });
        if (res.ok) {
          const data = await res.json();
          if (data.userStatus) {
            this.userStatus = data.userStatus;
            updateStatusDot(data.userStatus);
          }
          if (data.isPlaying && data.track) {
            const sameTrack = this.lastSpotifyActivity && (this.lastSpotifyActivity.sync_id === data.track.id || this.lastSpotifyActivity.details === data.track.title);
            const currentStart = sameTrack && this.lastSpotifyActivity.timestamps ? this.lastSpotifyActivity.timestamps.start : Date.now();
            const currentEnd = currentStart + (data.track.durationMs || 180000);

            this.lastSpotifyActivity = {
              name: 'Spotify',
              type: 2,
              details: data.track.title,
              state: data.track.artist,
              sync_id: data.track.id,
              timestamps: { start: currentStart, end: currentEnd },
              assets: { large_text: data.track.album || '' },
            };
          }
        }
      } catch (e) {}
    }

    async syncTick() {
      if (this.userStatus === 'invisible' || this.userStatus === 'offline') {
        liveLyricTextEl.textContent = '⚪ Status is INVISIBLE. Sync paused automatically.';
        trackTitleEl.textContent = 'Status is Invisible';
        trackArtistEl.textContent = 'Switch status to Online/Idle/DND to resume lyrics';
        if (this.lastStatusText !== '__INVISIBLE__') {
          this.lastStatusText = '__INVISIBLE__';
          appendLog(`[STATUS RULE] User is INVISIBLE/OFFLINE. Skipping status updates.`, 'warning');
        }
        return;
      }

      const now = Date.now();
      if (now - this.restFallbackTimer > 2000) {
        this.restFallbackTimer = now;
        await this.pollRestProfileFallback();
      }

      if (this.lastSpotifyActivity && this.lastSpotifyActivity.timestamps && this.lastSpotifyActivity.timestamps.end) {
        if (Date.now() > this.lastSpotifyActivity.timestamps.end + 5000) {
          this.lastSpotifyActivity = null;
        }
      }

      const spotifyAct = this.lastSpotifyActivity;
      if (!spotifyAct || !spotifyAct.details) {
        trackTitleEl.textContent = 'No Track Playing';
        trackArtistEl.textContent = 'Play music on Spotify to start lyrics';
        liveLyricTextEl.textContent = '🎵 Waiting for Spotify playback...';
        this.currentTrackId = null;
        return;
      }

      const startTime = spotifyAct.timestamps ? spotifyAct.timestamps.start : Date.now();
      const endTime = spotifyAct.timestamps ? spotifyAct.timestamps.end : null;
      const durationMs = endTime && startTime ? endTime - startTime : 0;
      const progressMs = Math.max(0, Date.now() - startTime);

      const track = {
        id: spotifyAct.sync_id || `${spotifyAct.details}-${spotifyAct.state}`,
        title: spotifyAct.details,
        artist: spotifyAct.state || 'Unknown Artist',
        album: spotifyAct.assets ? spotifyAct.assets.large_text : '',
        durationMs: durationMs,
      };

      trackTitleEl.textContent = track.title;
      trackArtistEl.textContent = track.artist;

      if (this.currentTrackId !== track.id) {
        this.currentTrackId = track.id;
        appendLog(`[SPOTIFY NOW PLAYING] ${track.title} - ${track.artist}`, 'spotify');

        this.currentLyrics = await getLyricsForTrack(track);
        if (this.currentLyrics && this.currentLyrics.length > 0) {
          appendLog(`[LYRICS ENGINE] Found ${this.currentLyrics.length} synced lyric lines.`, 'lrclib');
        } else {
          appendLog(`[LYRICS ENGINE] No synced lyrics found for this track.`, 'warning');
        }
      }

      const offsetMs = parseInt(offsetInput.value || '0', 10);
      const activeLine = getActiveLyricLine(this.currentLyrics, progressMs, offsetMs);

      const formattedStatus = activeLine
        ? `🎵 | ${activeLine.text}`.substring(0, 128)
        : `🎵 ${track.title} - ${track.artist}`.substring(0, 128);

      liveLyricTextEl.textContent = formattedStatus;

      if (formattedStatus !== this.lastStatusText) {
        this.lastStatusText = formattedStatus;

        try {
          const patchRes = await fetch('https://discord.com/api/v9/users/@me/settings', {
            method: 'PATCH',
            headers: {
              Authorization: this.token,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              custom_status: { text: formattedStatus },
            }),
          });

          if (patchRes.ok) {
            appendLog(`[STATUS BALANCER] Updated status: "${formattedStatus}"`, 'balancer');
          } else {
            appendLog(`[ERROR] Failed to update Discord status (HTTP ${patchRes.status})`, 'error');
          }
        } catch (err) {
          appendLog(`[ERROR] Status patch failed: ${err.message}`, 'error');
        }
      }
    }

    cleanup() {
      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      if (this.loopInterval) clearInterval(this.loopInterval);
      if (this.worker) {
        this.worker.postMessage('stop');
        this.worker.terminate();
        this.worker = null;
      }
      this.heartbeatInterval = null;
      this.reconnectTimer = null;
      this.loopInterval = null;
    }

    disconnect() {
      this.isManualDisconnect = true;
      this.cleanup();
      if (this.ws) {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        try {
          this.ws.close();
        } catch (e) {}
        this.ws = null;
      }
    }
  }

  async function getLyricsForTrack(track) {
    if (!track || !track.title) return null;
    const spotifyToken = getSecureToken('spotify_access_token');

    try {
      const params = new URLSearchParams({
        trackId: track.id || '',
        title: track.title || '',
        artist: track.artist || '',
        durationMs: track.durationMs || 180000,
      });

      const res = await fetch(`/api/spotify/lyrics?${params.toString()}`, {
        headers: spotifyToken ? { Authorization: spotifyToken } : {},
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.lines && Array.isArray(data.lines) && data.lines.length > 0) {
          if (data.source === 'spotify_official' || data.source === 'spotify_official_auto_timed') {
            appendLog(`[SPOTIFY OFFICIAL LYRICS] Loaded ${data.lines.length} synced lyric lines directly from Spotify!`, 'success');
          } else if (data.source === 'genius') {
            appendLog(`[GENIUS LYRICS] Loaded ${data.lines.length} lyric lines from Genius Database!`, 'success');
          } else if (data.source === 'netease') {
            appendLog(`[NETEASE LYRICS] Loaded ${data.lines.length} synced lyric lines from NetEase Cloud Music!`, 'success');
          } else if (data.source === 'lrclib_plain_auto_timed') {
            appendLog(`[LRCLIB LYRICS ENGINE] Loaded ${data.lines.length} lyric lines (Auto-Paced Sync Engine active)!`, 'success');
          } else {
            appendLog(`[LRCLIB] Loaded ${data.lines.length} synced lyric lines from LRCLIB database.`, 'lrclib');
          }
          return data.lines;
        }
      }
    } catch (e) {
      appendLog(`[ERROR] Failed to fetch lyrics: ${e.message}`, 'error');
    }

    return null;
  }

  function cleanTrackTitle(title) {
    if (!title) return '';
    return title
      .replace(/[\(\[\{].*?[\)\]\}]/g, '')
      .replace(/-.*$/, '')
      .trim();
  }

  async function fetchLyricsFromLRCLIB(track) {
    try {
      const params = new URLSearchParams({
        track_name: track.title,
        artist_name: track.artist,
      });
      if (track.album) params.append('album_name', track.album);
      if (track.durationMs) params.append('duration', Math.round(track.durationMs / 1000).toString());

      let res = await fetch(`https://lrclib.net/api/get?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.syncedLyrics) return parseLRC(data.syncedLyrics);
      }

      const cleaned = cleanTrackTitle(track.title);
      if (cleaned && cleaned !== track.title) {
        const cleanParams = new URLSearchParams({
          track_name: cleaned,
          artist_name: track.artist,
        });
        res = await fetch(`https://lrclib.net/api/get?${cleanParams.toString()}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.syncedLyrics) return parseLRC(data.syncedLyrics);
        }
      }

      const searchQuery = `${cleaned || track.title} ${track.artist}`.trim();
      const searchRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(searchQuery)}`);
      if (searchRes.ok) {
        const results = await searchRes.json();
        if (Array.isArray(results) && results.length > 0) {
          const matched = results.find((item) => item.syncedLyrics && item.syncedLyrics.trim().length > 0);
          if (matched) return parseLRC(matched.syncedLyrics);
        }
      }

      return null;
    } catch (e) {
      return null;
    }
  }

  function parseLRC(lrcText) {
    if (!lrcText) return [];
    const lines = lrcText.split('\n');
    const result = [];
    const timeRegex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]/g;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      timeRegex.lastIndex = 0;
      let match;
      const timestamps = [];
      while ((match = timeRegex.exec(trimmed)) !== null) {
        const minutes = parseInt(match[1], 10);
        const seconds = parseInt(match[2], 10);
        let ms = 0;
        if (match[3]) {
          ms = match[3].length === 2 ? parseInt(match[3], 10) * 10 : parseInt(match[3], 10);
        }
        timestamps.push(minutes * 60 * 1000 + seconds * 1000 + ms);
      }
      const lyricText = trimmed.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim();
      for (const timeMs of timestamps) {
        result.push({ ms: timeMs, text: lyricText });
      }
    }
    result.sort((a, b) => a.ms - b.ms);
    return result;
  }

  function getActiveLyricLine(parsedLines, currentMs, offsetMs = 0) {
    if (!parsedLines || parsedLines.length === 0) return null;
    const adjustedMs = currentMs + offsetMs;
    let activeLine = null;
    for (let i = 0; i < parsedLines.length; i++) {
      if (parsedLines[i].ms <= adjustedMs) {
        activeLine = parsedLines[i];
      } else {
        break;
      }
    }
    return activeLine;
  }

  function updateStatusDot(status) {
    userStatusDot.className = 'status-dot';
    if (status === 'online') userStatusDot.classList.add('dot-online');
    else if (status === 'idle') userStatusDot.classList.add('dot-idle');
    else if (status === 'dnd') userStatusDot.classList.add('dot-dnd');
    else userStatusDot.classList.add('dot-invisible');
  }
});
