# LyricStatus - Discord Spotify Lyric Status

Aplikasi web dan Node.js untuk menyinkronkan lirik lagu yang sedang diputar di Spotify ke Custom Status akun Discord secara real-time, dengan penyimpanan token berbasis sesi server (Upstash Redis).

Dibangun oleh **AhmadDev02**.

---

## Deskripsi Singkat

LyricStatus membaca lagu yang sedang diputar di Spotify, mencari baris lirik yang tersinkronisasi waktunya, lalu memperbarui Custom Status Discord secara otomatis mengikuti detik lagu tanpa menyimpan token Discord maupun Spotify di browser.

---

## Deskripsi Panjang

LyricStatus dirancang sebagai dasbor pemantau lirik dan pengatur sinkronisasi status Discord yang dapat dijalankan di Vercel maupun server Node.js lokal.

Alur kerjanya berjalan di sisi server:
1. **Penyimpanan Sesi Server:** Saat pengguna memasukkan Discord User Token atau login melalui Spotify OAuth, token disimpan di **Upstash Redis** (atau memori server saat pengembangan lokal tanpa Redis). Browser hanya menerima cookie `HttpOnly` berisi ID sesi acak (`ls_sid`), sehingga token tidak pernah ditulis ke `localStorage`, `sessionStorage`, atau kode sumber.
2. **Deteksi Lagu Multi-Jalur:** Endpoint sinkronisasi (`/api/sync`) memprioritaskan Spotify Web API jika akun Spotify terhubung dan diizinkan. Jika tidak tersedia atau terkena batas `HTTP 403` (misalnya akun Free atau Development Mode), server otomatis mengambil aktivitas Spotify langsung dari **Discord Gateway Presence** menggunakan token sesi server.
3. **Pencarian Lirik Berlapis:** Server mencari lirik berdasarkan prioritas sumber: Spotify Color-Lyrics resmi (untuk akun Spotify Premium aktif), Genius, NetEase Cloud Music, dan LRCLIB. Jika lagu hanya memiliki lirik teks tanpa stempel waktu, sistem membaginya secara merata sepanjang durasi lagu (*Auto-Paced Text*).
4. **Pembaruan Status Terkendali:** Status Discord hanya dikirim melalui `PATCH /users/@me/settings` ketika teks lirik berubah, dan otomatis dijeda saat status akun Discord berada pada posisi **Invisible** atau **Offline**.

---

## Fitur Utama

- **Monitor Lirik Langsung:** Menampilkan sampul album, judul lagu, artis, progress bar durasi, label sumber lirik (`LRCLIB SYNCED`, `NETEASE`, `GENIUS`, `SPOTIFY OFFICIAL`), pratinjau status Discord aktif, dan daftar baris lirik yang otomatis tersorot mengikuti waktu lagu.
- **Sesi Server Upstash Redis:** Token Discord dan OAuth Spotify disimpan sepenuhnya di server Redis (dengan dukungan enkripsi opsional AES-256-GCM melalui `SESSION_SECRET`), terpisah per pengguna.
- **Mode Tampilan Gelap dan Terang:** Pengalih tema (`Mode Gelap` / `Mode Terang`) di bilah atas dengan kontras teks yang terjaga di kedua mode.
- **Aturan Status Discord Otomatis:**
  - **Online**, **Idle**, dan **Do Not Disturb (DND)**: Sinkronisasi lirik berjalan normal.
  - **Invisible / Offline**: Sinkronisasi otomatis dijeda untuk menjaga privasi pengguna.
- **Kontrol Sinkronisasi dan Offset Waktu:** Sakelar *Auto Status Sync* (interval 2 detik), tombol *Sync Sekarang* manual, serta pengatur `Offset (ms)` dengan stepper `-100` / `+100` untuk menggeser ketepatan waktu lirik.
- **Catatan Aktivitas Server:** Panel log yang menampilkan respons langsung dari backend (status sync, sumber lirik, pembaruan status, dan pesan diagnostik jika terjadi kendala).
- **Dukungan Mode Web dan CLI Lokal:** Bisa dijalankan sebagai web dashboard (`npm run web` atau di Vercel) maupun sebagai skrip terminal (`npm start`).

---

## Peringatan Penting (Ketentuan Discord)

> Mengotomatiskan pembaruan Custom Status menggunakan Discord User Token melanggar Ketentuan Layanan (Terms of Service) Discord. Project ini membatasi pembaruan status hanya saat teks lirik berubah untuk mengurangi frekuensi permintaan API, namun risiko penggunaan sepenuhnya berada di tangan pengguna. Jangan pernah membagikan Discord User Token Anda kepada pihak lain.

---

## Konfigurasi Environment Variables (`.env`)

Salin [.env.example](.env.example) menjadi `.env` lalu isi variabel berikut:

| Variabel | Sifat | Keterangan |
| :--- | :--- | :--- |
| `UPSTASH_REDIS_REST_URL` | Wajib di Vercel | REST URL dari database Upstash Redis |
| `UPSTASH_REDIS_REST_TOKEN` | Wajib di Vercel | REST Token dari database Upstash Redis |
| `SESSION_SECRET` | Opsional | Kunci acak panjang untuk enkripsi payload sesi AES-256-GCM di Redis |
| `SPOTIFY_CLIENT_ID` | Opsional (untuk OAuth Spotify) | Client ID dari Spotify Developer Dashboard |
| `SPOTIFY_CLIENT_SECRET` | Opsional (untuk OAuth Spotify) | Client Secret dari Spotify Developer Dashboard |
| `SPOTIFY_REDIRECT_URI` | Opsional (untuk OAuth Spotify) | URL callback OAuth, misal `http://localhost:3000/api/spotify/callback` atau URL Vercel Anda |
| `WEB_PORT` | Opsional | Port server web lokal (default `3000`) |
| `DISCORD_TOKEN` | Khusus mode CLI | Discord User Token jika menjalankan `npm start` di terminal |
| `LYRIC_OFFSET_MS` | Khusus mode CLI | Offset awal dalam milidetik (default `0`) |

---

## Menjalankan Secara Lokal

1. Pasang dependensi:
   ```bash
   npm install
   ```
2. Siapkan file `.env` sesuai tabel di atas.
3. Jalankan web dashboard:
   ```bash
   npm run web
   ```
4. Buka `http://localhost:3000` di browser.

Untuk menjalankan versi terminal (CLI) tanpa antarmuka web:
```bash
npm start
```

---

## Panduan Deploy ke Vercel dengan Upstash Redis

1. **Buat Database Redis di Upstash:**
   - Daftar atau masuk ke [console.upstash.com](https://console.upstash.com) (tersedia paket **Free Tier**).
   - Buat database baru, lalu salin `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN` dari bagian **REST API**.
2. **Push ke GitHub dan Hubungkan ke Vercel:**
   - Pastikan `.env` dan `tokens.json` tidak ikut ter-commit (sudah masuk `.gitignore`).
   - Impor repository di [Vercel Dashboard](https://vercel.com/dashboard).
3. **Isi Environment Variables di Vercel:**
   - Masuk ke **Settings > Environment Variables**, lalu tambahkan `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, serta variabel opsional `SESSION_SECRET`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, dan `SPOTIFY_REDIRECT_URI` (`https://NAMA-PROJECT.vercel.app/api/spotify/callback`).
4. **Atur Redirect URI Spotify (jika memakai Login Spotify):**
   - Di [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), tambahkan Redirect URI Vercel Anda ke pengaturan aplikasi, dan daftarkan email akun pengguna di menu **User Management** selama aplikasi masih berada dalam Development Mode.
5. **Deploy:**
   - Lakukan **Redeploy** agar seluruh variabel lingkungan aktif.

---

## Cara Mengambil Discord User Token

1. Buka [discord.com/app](https://discord.com/app) di browser komputer dan login ke akun Discord Anda.
2. Buka **Developer Tools** dengan menekan `F12` (`Cmd + Option + I` di Mac atau `Ctrl + Shift + I` di Windows).
3. Pilih tab **Network**, aktifkan filter **Fetch/XHR**, lalu ketik `@me` pada kotak pencarian.
4. Muat ulang halaman (`Cmd + R` / `Ctrl + R` / `F5`) dengan Developer Tools tetap terbuka.
5. Klik request `@me` (misalnya `quests/@me`), buka tab **Headers**, gulir ke **Request Headers**, lalu salin nilai pada baris `authorization:`.
6. Tempel token tersebut pada kolom **Akun Discord** di web dashboard dan klik **Simpan ke Sesi Server**.

---

Hak Cipta &copy; 2026 **AhmadDev02**. Lisensi MIT.
