document.addEventListener('DOMContentLoaded', () => {
  const htmlEl = document.documentElement;
  const themeToggleBtn = document.getElementById('theme-toggle-btn');
  const themeToggleLabel = document.getElementById('theme-toggle-label');
  const themeIconSun = document.getElementById('theme-icon-sun');
  const themeIconMoon = document.getElementById('theme-icon-moon');

  const storageBadge = document.getElementById('storage-badge');
  const storageLabel = document.getElementById('storage-label');
  const redisWarningBanner = document.getElementById('redis-warning-banner');
  const logoutAllBtn = document.getElementById('logout-all-btn');

  const discordForm = document.getElementById('discord-connect-form');
  const discordTokenInput = document.getElementById('discord-token-input');
  const toggleTokenVisBtn = document.getElementById('toggle-token-vis-btn');
  const saveDiscordTokenBtn = document.getElementById('save-discord-token-btn');
  const discordConnectedView = document.getElementById('discord-connected-view');
  const discordConnTag = document.getElementById('discord-conn-tag');
  const discordAvatarImg = document.getElementById('discord-avatar-img');
  const discordAvatarFallback = document.getElementById('discord-avatar-fallback');
  const discordUsernameText = document.getElementById('discord-username-text');
  const discordStatusText = document.getElementById('discord-status-text');
  const clearDiscordTokenBtn = document.getElementById('clear-discord-token-btn');

  const spotifyConnTag = document.getElementById('spotify-conn-tag');
  const spotifyDisconnectedView = document.getElementById('spotify-disconnected-view');
  const spotifyConnectedView = document.getElementById('spotify-connected-view');
  const spotifyUsernameText = document.getElementById('spotify-username-text');
  const spotifyWarningText = document.getElementById('spotify-warning-text');
  const disconnectSpotifyBtn = document.getElementById('disconnect-spotify-btn');

  const syncEngineBadge = document.getElementById('sync-engine-badge');
  const syncErrorBox = document.getElementById('sync-error-box');
  const syncErrorMessage = document.getElementById('sync-error-message');
  const retrySyncBtn = document.getElementById('retry-sync-btn');

  const albumArtImg = document.getElementById('album-art-img');
  const albumArtPlaceholder = document.getElementById('album-art-placeholder');
  const trackTitleEl = document.getElementById('track-title');
  const trackArtistEl = document.getElementById('track-artist');
  const lyricSourceChip = document.getElementById('lyric-source-chip');
  const progressCurrentEl = document.getElementById('progress-current');
  const progressTotalEl = document.getElementById('progress-total');
  const progressFillEl = document.getElementById('progress-fill');

  const discordPresenceChip = document.getElementById('discord-presence-chip');
  const liveLyricTextEl = document.getElementById('live-lyric-text');

  const lyricsEmptyState = document.getElementById('lyrics-empty-state');
  const lyricsEmptyTitle = document.getElementById('lyrics-empty-title');
  const lyricsEmptyDesc = document.getElementById('lyrics-empty-desc');
  const lyricsLoadingState = document.getElementById('lyrics-loading-state');
  const lyricsLinesList = document.getElementById('lyrics-lines-list');

  const toggleSyncBtn = document.getElementById('toggle-sync-btn');
  const offsetInput = document.getElementById('offset-input');
  const offsetMinusBtn = document.getElementById('offset-minus-btn');
  const offsetPlusBtn = document.getElementById('offset-plus-btn');
  const manualSyncBtn = document.getElementById('manual-sync-btn');

  const terminalLogsEl = document.getElementById('terminal-logs');
  const logCountBadge = document.getElementById('log-count-badge');
  const clearConsoleBtn = document.getElementById('clear-console-btn');

  const tokenGuideBtn = document.getElementById('token-guide-btn');
  const tokenModal = document.getElementById('token-modal');
  const closeModalBtn = document.getElementById('close-modal-btn');

  const customAlertModal = document.getElementById('custom-alert-modal');
  const customAlertTitle = document.getElementById('custom-alert-title');
  const customAlertMessage = document.getElementById('custom-alert-message');
  const customAlertOkBtn = document.getElementById('custom-alert-ok-btn');
  const toastContainer = document.getElementById('toast-container');

  // Remove any legacy tokens from browser storage so nothing remains client-side
  try {
    ['discord_token', 'spotify_access_token', 'spotify_refresh_token', 'auto_sync_enabled', 'lyric_offset_ms'].forEach((k) => {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    });
  } catch (e) {}

  let sessionState = null;
  let syncWorker = null;
  let syncIntervalId = null;
  let uiTickerId = null;
  let isSyncInFlight = false;
  let lastTriggerEl = null;
  let logCount = 0;

  let lastTrackLogId = null;
  let lastDiagnosticLog = '';
  let currentTrack = null;
  let currentLyrics = [];
  let lastServerProgressMs = 0;
  let lastServerFetchAt = 0;
  let lastActiveIndex = -1;

  // Theme Switcher (UI preference only, zero tokens)
  function applyTheme(theme) {
    const isLight = theme === 'light';
    htmlEl.setAttribute('data-theme', isLight ? 'light' : 'dark');
    themeToggleBtn.setAttribute('aria-pressed', String(isLight));
    themeToggleLabel.textContent = isLight ? 'Mode Gelap' : 'Mode Terang';
    themeIconSun.classList.toggle('hidden', isLight);
    themeIconMoon.classList.toggle('hidden', !isLight);
    try {
      localStorage.setItem('ls_ui_theme', isLight ? 'light' : 'dark');
    } catch (e) {}
  }

  let initialTheme = 'dark';
  try {
    const savedTheme = localStorage.getItem('ls_ui_theme');
    if (savedTheme === 'light' || savedTheme === 'dark') {
      initialTheme = savedTheme;
    }
  } catch (e) {}
  applyTheme(initialTheme);

  themeToggleBtn.addEventListener('click', () => {
    const current = htmlEl.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    applyTheme(current === 'light' ? 'dark' : 'light');
  });

  // Integrity check for author credit
  const footerText = document.querySelector('.app-footer')?.textContent || '';
  if (!footerText.includes('AhmadDev02')) {
    appendLog('[COPYRIGHT] Atribusi AhmadDev02 tidak ditemukan pada footer.', 'error');
  }

  function appendLog(message, type = 'info') {
    const line = document.createElement('div');
    line.className = `log-line log-${type}`;
    const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
    line.textContent = `[${time}] ${message}`;
    terminalLogsEl.appendChild(line);
    terminalLogsEl.scrollTop = terminalLogsEl.scrollHeight;
    logCount += 1;
    logCountBadge.textContent = `${logCount} baris`;
  }

  clearConsoleBtn.addEventListener('click', () => {
    terminalLogsEl.innerHTML = '';
    logCount = 0;
    logCountBadge.textContent = '0 baris';
    appendLog('Catatan log dibersihkan.', 'info');
  });

  function showToast(message, title = 'Notifikasi', type = 'info', duration = 3600) {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast-notification toast-${type}`;

    const body = document.createElement('div');
    const h = document.createElement('p');
    h.className = 'toast-title';
    h.textContent = title;
    const p = document.createElement('p');
    p.className = 'toast-message';
    p.textContent = message;
    body.appendChild(h);
    body.appendChild(p);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close-btn';
    closeBtn.setAttribute('aria-label', 'Tutup notifikasi');
    closeBtn.textContent = '×';

    const dismiss = () => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };
    closeBtn.addEventListener('click', dismiss);

    toast.appendChild(body);
    toast.appendChild(closeBtn);
    toastContainer.appendChild(toast);

    if (duration > 0) {
      setTimeout(dismiss, duration);
    }
  }

  function openModal(modalEl, triggerEl, focusTarget) {
    lastTriggerEl = triggerEl || document.activeElement;
    modalEl.classList.remove('hidden');
    if (focusTarget) focusTarget.focus();
  }

  function closeModal(modalEl) {
    modalEl.classList.add('hidden');
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
      lastTriggerEl.focus();
      lastTriggerEl = null;
    }
  }

  function showAlertModal(message, title = 'Pemberitahuan') {
    customAlertTitle.textContent = title;
    customAlertMessage.textContent = message;
    openModal(customAlertModal, document.activeElement, customAlertOkBtn);
  }

  customAlertOkBtn.addEventListener('click', () => closeModal(customAlertModal));
  customAlertModal.addEventListener('click', (e) => {
    if (e.target === customAlertModal) closeModal(customAlertModal);
  });

  tokenGuideBtn.addEventListener('click', () => openModal(tokenModal, tokenGuideBtn, closeModalBtn));
  closeModalBtn.addEventListener('click', () => closeModal(tokenModal));
  tokenModal.addEventListener('click', (e) => {
    if (e.target === tokenModal) closeModal(tokenModal);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!customAlertModal.classList.contains('hidden')) {
        closeModal(customAlertModal);
      } else if (!tokenModal.classList.contains('hidden')) {
        closeModal(tokenModal);
      }
    }
  });

  toggleTokenVisBtn.addEventListener('click', () => {
    const isPassword = discordTokenInput.type === 'password';
    discordTokenInput.type = isPassword ? 'text' : 'password';
    toggleTokenVisBtn.setAttribute('aria-label', isPassword ? 'Sembunyikan token' : 'Tampilkan token');
  });

  function formatMs(ms) {
    const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min}:${String(sec).padStart(2, '0')}`;
  }

  function formatStatusLabel(status) {
    const map = {
      online: 'Online',
      idle: 'Idle',
      dnd: 'Do Not Disturb',
      invisible: 'Invisible (Dijeda)',
      offline: 'Offline (Dijeda)',
    };
    return map[status] || 'Online';
  }

  function applyPresenceChip(status) {
    discordPresenceChip.className = 'presence-chip';
    if (!sessionState?.discord?.connected) {
      discordPresenceChip.classList.add('presence-offline');
      discordPresenceChip.textContent = 'Belum Terhubung';
      return;
    }
    if (status === 'idle') discordPresenceChip.classList.add('presence-idle');
    else if (status === 'dnd') discordPresenceChip.classList.add('presence-dnd');
    else if (status === 'invisible' || status === 'offline') discordPresenceChip.classList.add('presence-offline');
    else discordPresenceChip.classList.add('presence-online');
    discordPresenceChip.textContent = formatStatusLabel(status);
  }

  function setLyricsViewState(mode) {
    lyricsEmptyState.classList.toggle('hidden', mode !== 'empty');
    lyricsLoadingState.classList.toggle('hidden', mode !== 'loading');
    lyricsLinesList.classList.toggle('hidden', mode !== 'active');
  }

  function renderSessionUI(session) {
    sessionState = session;

    const backend = session?.storageBackend || 'unconfigured';
    if (backend === 'upstash-redis') {
      storageLabel.textContent = session.encryptedAtRest ? 'Redis Terenkripsi' : 'Sesi Upstash Redis';
      storageBadge.title = 'Token disimpan aman di server Upstash Redis, tidak ada di browser.';
      redisWarningBanner.classList.add('hidden');
    } else if (backend === 'local-memory') {
      storageLabel.textContent = 'Sesi Memori Server Lokal';
      storageBadge.title = 'Mode pengembangan lokal di memori server, tidak disimpan di browser.';
      redisWarningBanner.classList.add('hidden');
    } else {
      storageLabel.textContent = 'Redis Belum Siap';
      redisWarningBanner.classList.remove('hidden');
    }

    const discordConnected = Boolean(session?.discord?.connected);
    const spotifyConnected = Boolean(session?.spotify?.connected);

    logoutAllBtn.classList.toggle('hidden', !discordConnected && !spotifyConnected);

    // Discord panel
    discordForm.classList.toggle('hidden', discordConnected);
    discordConnectedView.classList.toggle('hidden', !discordConnected);
    discordConnTag.textContent = discordConnected ? 'Terhubung' : 'Belum Terhubung';
    discordConnTag.className = `conn-tag ${discordConnected ? 'conn-on' : 'conn-off'}`;

    if (discordConnected) {
      const name = session.discord.globalName || session.discord.username || 'Pengguna Discord';
      discordUsernameText.textContent = name;
      discordStatusText.textContent = `Status: ${formatStatusLabel(session.discord.status)}`;
      if (session.discord.avatarUrl) {
        discordAvatarImg.src = session.discord.avatarUrl;
        discordAvatarImg.classList.remove('hidden');
        discordAvatarFallback.classList.add('hidden');
      } else {
        discordAvatarImg.classList.add('hidden');
        discordAvatarFallback.textContent = name.charAt(0).toUpperCase();
        discordAvatarFallback.classList.remove('hidden');
      }
      applyPresenceChip(session.discord.status);
    } else {
      applyPresenceChip(null);
    }

    // Spotify panel
    spotifyDisconnectedView.classList.toggle('hidden', spotifyConnected);
    spotifyConnectedView.classList.toggle('hidden', !spotifyConnected);
    spotifyConnTag.textContent = spotifyConnected ? 'Terhubung' : 'Opsional';
    spotifyConnTag.className = `conn-tag ${spotifyConnected ? 'conn-on' : 'conn-off'}`;
    if (spotifyConnected) {
      spotifyUsernameText.textContent = session.spotify.displayName || 'Spotify User';
      if (session.spotify.warning) {
        spotifyWarningText.textContent = session.spotify.warning;
        spotifyWarningText.classList.remove('hidden');
      } else {
        spotifyWarningText.classList.add('hidden');
      }
    } else {
      spotifyWarningText.classList.add('hidden');
    }

    // Preferences
    if (session?.preferences) {
      offsetInput.value = String(session.preferences.offsetMs ?? 0);
      toggleSyncBtn.checked = Boolean(session.preferences.autoSync) && discordConnected;
    }

    if (!discordConnected) {
      lyricsEmptyTitle.textContent = 'Hubungkan Discord Terlebih Dahulu';
      lyricsEmptyDesc.textContent = 'Masukkan Discord User Token di panel Akun Discord agar engine dapat membaca status dan memperbarui lirik.';
      setLyricsViewState('empty');
    } else if (!currentTrack) {
      lyricsEmptyTitle.textContent = 'Siap Memantau Pemutaran';
      lyricsEmptyDesc.textContent = 'Putar lagu di Spotify lalu aktifkan Auto Status Sync atau klik Sync Sekarang.';
      setLyricsViewState('empty');
    }
  }

  function renderLyricsList(lines, activeIndex) {
    if (!Array.isArray(lines) || lines.length === 0) {
      return;
    }

    if (lyricsLinesList.dataset.trackId !== String(currentTrack?.id || '')) {
      lyricsLinesList.innerHTML = '';
      lyricsLinesList.dataset.trackId = String(currentTrack?.id || '');

      lines.forEach((line, idx) => {
        const li = document.createElement('li');
        li.className = 'lyric-item';
        li.dataset.index = String(idx);

        const ts = document.createElement('span');
        ts.className = 'lyric-ts';
        ts.textContent = formatMs(line.ms);

        const txt = document.createElement('span');
        txt.textContent = line.text;

        li.appendChild(ts);
        li.appendChild(txt);
        lyricsLinesList.appendChild(li);
      });
    }

    if (activeIndex !== lastActiveIndex) {
      const prevEl = lyricsLinesList.querySelector('.lyric-item.is-active');
      if (prevEl) prevEl.classList.remove('is-active');

      if (activeIndex >= 0) {
        const nextEl = lyricsLinesList.querySelector(`.lyric-item[data-index="${activeIndex}"]`);
        if (nextEl) {
          nextEl.classList.add('is-active');
          nextEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }
      lastActiveIndex = activeIndex;
    }
  }

  function resetTrackDisplay(titleText, subtitleText, statusText) {
    currentTrack = null;
    currentLyrics = [];
    lastActiveIndex = -1;
    lyricsLinesList.dataset.trackId = '';
    lyricsLinesList.innerHTML = '';

    trackTitleEl.textContent = titleText;
    trackArtistEl.textContent = subtitleText;
    lyricSourceChip.classList.add('hidden');
    albumArtImg.classList.add('hidden');
    albumArtPlaceholder.classList.remove('hidden');
    progressCurrentEl.textContent = '0:00';
    progressTotalEl.textContent = '0:00';
    progressFillEl.style.width = '0%';
    liveLyricTextEl.textContent = statusText;
  }

  function updateLocalProgressUI() {
    if (!currentTrack || !currentTrack.durationMs) return;
    const elapsed = Date.now() - lastServerFetchAt;
    const estimatedMs = Math.min(currentTrack.durationMs, lastServerProgressMs + elapsed);
    progressCurrentEl.textContent = formatMs(estimatedMs);
    progressTotalEl.textContent = formatMs(currentTrack.durationMs);
    const pct = Math.min(100, Math.max(0, (estimatedMs / currentTrack.durationMs) * 100));
    progressFillEl.style.width = `${pct.toFixed(1)}%`;

    if (currentLyrics.length > 0) {
      const offsetMs = parseInt(offsetInput.value || '0', 10) || 0;
      const adjusted = estimatedMs + offsetMs;
      let idx = -1;
      for (let i = 0; i < currentLyrics.length; i++) {
        if (currentLyrics[i].ms <= adjusted) idx = i;
        else break;
      }
      renderLyricsList(currentLyrics, idx);
    }
  }

  async function runSyncTick(isManual = false) {
    if (isSyncInFlight) return;
    if (!sessionState?.discord?.connected) {
      if (isManual) showToast('Hubungkan Discord terlebih dahulu sebelum sinkronisasi.', 'Perhatian', 'warning');
      return;
    }

    isSyncInFlight = true;
    syncErrorBox.classList.add('hidden');

    if (isManual && !currentTrack) {
      setLyricsViewState('loading');
    }

    try {
      const offset = parseInt(offsetInput.value || '0', 10) || 0;
      const res = await fetch(`/api/sync?offset=${encodeURIComponent(offset)}`, {
        method: 'POST',
      });
      const data = await res.json();

      if (Array.isArray(data.logs)) {
        data.logs.forEach((msg) => {
          const type = msg.includes('[ERROR]') ? 'error' : msg.includes('[STATUS]') ? 'success' : 'info';
          appendLog(msg, type);
        });
      }

      if (!res.ok) {
        syncErrorMessage.textContent = data.error || `Gagal melakukan sync (HTTP ${res.status}).`;
        syncErrorBox.classList.remove('hidden');
        if (res.status === 401) {
          stopAutoSync(false);
          await loadSession();
        }
        return;
      }

      if (data.userStatus) {
        applyPresenceChip(data.userStatus);
        if (sessionState?.discord) {
          sessionState.discord.status = data.userStatus;
          discordStatusText.textContent = `Status: ${formatStatusLabel(data.userStatus)}`;
        }
      }

      if (data.isInvisible) {
        syncEngineBadge.textContent = 'Dijeda';
        syncEngineBadge.className = 'state-chip state-paused';
        resetTrackDisplay(
          'Status Discord Invisible',
          'Ubah status Discord ke Online, Idle, atau DND untuk melanjutkan lirik.',
          'Sinkronisasi dijeda otomatis karena status Invisible.'
        );
        lyricsEmptyTitle.textContent = 'Status Discord Invisible';
        lyricsEmptyDesc.textContent = 'Aturan privasi aktif: lirik dijeda saat status Discord Anda Invisible atau Offline.';
        setLyricsViewState('empty');
        return;
      }

      if (toggleSyncBtn.checked) {
        syncEngineBadge.textContent = 'Aktif';
        syncEngineBadge.className = 'state-chip state-running';
      }

      if (!data.isPlaying || !data.track) {
        lastTrackLogId = null;
        resetTrackDisplay(
          'Belum Ada Lagu Diputar',
          'Putar musik di Spotify untuk menampilkan lirik dan memperbarui status.',
          'Menunggu lagu diputar di Spotify.'
        );
        lyricsEmptyTitle.textContent = 'Tidak Ada Lagu Aktif';
        lyricsEmptyDesc.textContent =
          data.diagnostic ||
          'Pastikan Spotify sedang memutar lagu dan integrasi Spotify di Discord atau OAuth Spotify sudah terhubung.';
        if (data.diagnostic && data.diagnostic !== lastDiagnosticLog) {
          lastDiagnosticLog = data.diagnostic;
          appendLog(`[DIAGNOSTIC] ${data.diagnostic}`, 'warning');
        }
        setLyricsViewState('empty');
        return;
      }

      lastDiagnosticLog = '';
      if (lastTrackLogId !== data.track.id) {
        lastTrackLogId = data.track.id;
        appendLog(`[SPOTIFY] Memutar: ${data.track.title} - ${data.track.artist} (via ${data.playbackSource || 'server'})`, 'success');
      }

      currentTrack = data.track;
      currentLyrics = Array.isArray(data.lyricsLines) ? data.lyricsLines : [];
      lastServerProgressMs = data.track.progressMs || 0;
      lastServerFetchAt = Date.now();

      trackTitleEl.textContent = data.track.title;
      trackArtistEl.textContent = data.track.artist || 'Artis tidak diketahui';
      liveLyricTextEl.textContent = data.currentLyricLine || `🎵 ${data.track.title}`;

      if (data.lyricsSource && data.lyricsSource !== 'none') {
        lyricSourceChip.textContent = data.lyricsSource.replace(/_/g, ' ').toUpperCase();
        lyricSourceChip.classList.remove('hidden');
      } else {
        lyricSourceChip.classList.add('hidden');
      }

      if (data.track.albumArtUrl) {
        albumArtImg.src = data.track.albumArtUrl;
        albumArtImg.classList.remove('hidden');
        albumArtPlaceholder.classList.add('hidden');
      } else {
        albumArtImg.classList.add('hidden');
        albumArtPlaceholder.classList.remove('hidden');
      }

      updateLocalProgressUI();

      if (currentLyrics.length > 0) {
        setLyricsViewState('active');
        renderLyricsList(currentLyrics, data.activeLineIndex ?? -1);
      } else {
        lyricsEmptyTitle.textContent = 'Lirik Tidak Tersedia';
        lyricsEmptyDesc.textContent = 'Lirik untuk lagu ini belum ditemukan di database publik. Status Discord menampilkan judul lagu.';
        setLyricsViewState('empty');
      }
    } catch (err) {
      syncErrorMessage.textContent = `Koneksi ke server terganggu: ${err.message}`;
      syncErrorBox.classList.remove('hidden');
      appendLog(`[ERROR] ${err.message}`, 'error');
    } finally {
      isSyncInFlight = false;
    }
  }

  function startAutoSync() {
    stopAutoSync(false);
    syncEngineBadge.textContent = 'Aktif';
    syncEngineBadge.className = 'state-chip state-running';

    runSyncTick(false);

    try {
      const workerCode = `
        let timer = null;
        onmessage = function(e) {
          if (e.data === 'start') {
            if (timer) clearInterval(timer);
            timer = setInterval(function() { postMessage('tick'); }, 2000);
          } else if (e.data === 'stop') {
            if (timer) clearInterval(timer);
            timer = null;
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      syncWorker = new Worker(URL.createObjectURL(blob));
      syncWorker.onmessage = (e) => {
        if (e.data === 'tick') runSyncTick(false);
      };
      syncWorker.postMessage('start');
    } catch (e) {
      syncIntervalId = setInterval(() => runSyncTick(false), 2000);
    }

    uiTickerId = setInterval(updateLocalProgressUI, 350);
    appendLog('Auto Status Sync server dimulai (interval 2 detik).', 'success');
  }

  function stopAutoSync(logStop = true) {
    if (syncWorker) {
      syncWorker.postMessage('stop');
      syncWorker.terminate();
      syncWorker = null;
    }
    if (syncIntervalId) {
      clearInterval(syncIntervalId);
      syncIntervalId = null;
    }
    if (uiTickerId) {
      clearInterval(uiTickerId);
      uiTickerId = null;
    }
    syncEngineBadge.textContent = 'Berhenti';
    syncEngineBadge.className = 'state-chip state-idle';
    if (logStop) {
      appendLog('Auto Status Sync dihentikan.', 'warning');
    }
  }

  async function savePreferences(patch) {
    try {
      await fetch('/api/session/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    } catch (e) {}
  }

  // Discord Connect Submit
  discordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = discordTokenInput.value.trim();
    if (!token) {
      showAlertModal('Masukkan Discord User Token terlebih dahulu.', 'Token Kosong');
      return;
    }

    const originalText = saveDiscordTokenBtn.textContent;
    saveDiscordTokenBtn.disabled = true;
    saveDiscordTokenBtn.textContent = 'Memverifikasi...';

    try {
      const res = await fetch('/api/session/discord', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        appendLog(`[ERROR] ${data.error || 'Gagal menyimpan token Discord.'}`, 'error');
        showAlertModal(data.error || 'Token Discord tidak valid.', 'Verifikasi Gagal');
        return;
      }

      discordTokenInput.value = '';
      renderSessionUI(data.session);
      appendLog(`Akun Discord (${data.session.discord.username}) tersambung ke sesi server.`, 'success');
      showToast('Token Discord diverifikasi dan disimpan di sesi server.', 'Discord Terhubung', 'success');
    } catch (err) {
      showAlertModal(`Gagal menghubungi server: ${err.message}`, 'Kesalahan Jaringan');
    } finally {
      saveDiscordTokenBtn.disabled = false;
      saveDiscordTokenBtn.textContent = originalText;
    }
  });

  clearDiscordTokenBtn.addEventListener('click', async () => {
    stopAutoSync(false);
    try {
      const res = await fetch('/api/session/discord', { method: 'DELETE' });
      const data = await res.json();
      resetTrackDisplay('Belum Ada Lagu Diputar', 'Hubungkan akun Discord dan putar musik di Spotify untuk memulai.', 'Menunggu sinkronisasi aktif.');
      renderSessionUI(data.session);
      appendLog('Koneksi Discord diputus dan dihapus dari sesi server.', 'warning');
      showToast('Token Discord dihapus dari sesi server.', 'Discord Diputus', 'info');
    } catch (err) {
      showToast(err.message, 'Gagal Memutus', 'error');
    }
  });

  disconnectSpotifyBtn.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/session/spotify', { method: 'DELETE' });
      const data = await res.json();
      renderSessionUI(data.session);
      appendLog('Koneksi Spotify dihapus dari sesi server.', 'warning');
      showToast('Akun Spotify telah diputuskan dari sesi server.', 'Spotify Diputus', 'info');
    } catch (err) {
      showToast(err.message, 'Gagal Memutus', 'error');
    }
  });

  logoutAllBtn.addEventListener('click', async () => {
    stopAutoSync(false);
    try {
      await fetch('/api/session', { method: 'DELETE' });
      resetTrackDisplay('Belum Ada Lagu Diputar', 'Hubungkan akun Discord dan putar musik di Spotify untuk memulai.', 'Menunggu sinkronisasi aktif.');
      await loadSession();
      appendLog('Seluruh sesi server diakhiri dan cookie dibersihkan.', 'warning');
      showToast('Sesi server berhasil dihapus.', 'Sesi Berakhir', 'info');
    } catch (err) {
      showToast(err.message, 'Gagal Keluar', 'error');
    }
  });

  toggleSyncBtn.addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    if (enabled && !sessionState?.discord?.connected) {
      e.target.checked = false;
      showAlertModal('Hubungkan Discord Token ke sesi server terlebih dahulu sebelum mengaktifkan Auto Sync.', 'Discord Belum Terhubung');
      return;
    }

    await savePreferences({ autoSync: enabled });
    if (enabled) {
      startAutoSync();
      showToast('Sinkronisasi lirik otomatis aktif.', 'Auto Sync Aktif', 'success');
    } else {
      stopAutoSync(true);
      showToast('Sinkronisasi otomatis dihentikan.', 'Auto Sync Berhenti', 'info');
    }
  });

  function updateOffset(nextVal) {
    const clamped = Math.max(-10000, Math.min(10000, parseInt(nextVal, 10) || 0));
    offsetInput.value = String(clamped);
    savePreferences({ offsetMs: clamped });
    appendLog(`Offset waktu diatur ke ${clamped} ms.`, 'info');
  }

  offsetInput.addEventListener('change', (e) => updateOffset(e.target.value));
  offsetMinusBtn.addEventListener('click', () => updateOffset((parseInt(offsetInput.value, 10) || 0) - 100));
  offsetPlusBtn.addEventListener('click', () => updateOffset((parseInt(offsetInput.value, 10) || 0) + 100));

  manualSyncBtn.addEventListener('click', () => runSyncTick(true));
  retrySyncBtn.addEventListener('click', () => runSyncTick(true));

  async function loadSession() {
    try {
      const res = await fetch('/api/session');
      const data = await res.json();
      renderSessionUI(data);
      if (data?.discord?.connected && data?.preferences?.autoSync) {
        startAutoSync();
      }
    } catch (err) {
      appendLog(`[ERROR] Gagal membaca status sesi: ${err.message}`, 'error');
    }
  }

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('spotify_connected') === '1') {
    showToast('Akun Spotify berhasil tersambung ke sesi server.', 'Spotify Terhubung', 'success');
    appendLog('OAuth Spotify selesai. Token disimpan di sesi server.', 'success');
    window.history.replaceState({}, document.title, window.location.pathname);
  } else if (urlParams.get('spotify_error')) {
    showToast(`Otorisasi Spotify dibatalkan: ${urlParams.get('spotify_error')}`, 'OAuth Spotify', 'warning');
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  loadSession();
});
