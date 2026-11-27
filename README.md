<div align="center">

<img src="./assets/nagato-banner.jpg" alt="IJN Nagato (長門), flagship Sakura Empire dari Azur Lane — artwork situs anime resmi" width="920">

<h1>NAGATO MD</h1>

<p><strong>Sakura Empire Flagship WhatsApp Multi-Device Bot</strong></p>
<p>Berlayar bersama Nagato: asisten WhatsApp modular untuk AI, media, permainan, dan pengelolaan grup.</p>

<p>
  <img src="./assets/badges/nodejs.svg" alt="Node.js: engines belum ditetapkan di package.json">
  <img src="./assets/badges/esm.svg" alt="JavaScript: ES Module">
  <img src="./assets/badges/baileys.svg" alt="Baileys: Multi-Device">
  <img src="./assets/badges/plugins.svg" alt="Plugin: 686 file JavaScript">
  <img src="./assets/badges/architecture.svg" alt="Arsitektur: identitas LID dan PN, transaksi database berantrean">
</p>

<p><a href="#fitur-utama">Fitur</a> · <a href="#keunggulan-arsitektur">Arsitektur</a> · <a href="#instalasi-lokal">Instalasi</a> · <a href="#deployment-pterodactyl">Pterodactyl</a> · <a href="#credits--thanks">Credits</a></p>

</div>

## Tentang proyek

**NAGATO MD** adalah bot WhatsApp Multi-Device berbasis JavaScript ES Module dengan tema **IJN Nagato dari Azur Lane**. Sistem plugin mencakup percakapan AI, downloader, sticker maker, game dan RPG, utilitas, serta administrasi grup.

- **686 file plugin `.js`** tersedia di `plugins/`, termasuk hook otomatis dan handler jawaban. Ini **bukan** klaim 686 command unik atau 686 plugin berhasil dimuat.
- `package.json` menggunakan `"type": "module"` dan dependency `baileys` berupa alias `@whiskeysockets/baileys@7.0.0-rc14`.
- Penyimpanan runtime memakai **lowdb / JSONFile**, dengan layanan transaksi pengguna di [`lib/user-service.js`](./lib/user-service.js).

> Jumlah plugin adalah snapshot isi repositori. Satu file dapat memiliki beberapa alias, tidak memiliki command, atau gagal diimpor. Acuan plugin yang benar-benar aktif adalah log `Successfully Loaded … Plugins` saat startup. Audit menemukan kesalahan sintaks pada `plugins/ai-hutao.js`; file tersebut tetap dihitung sebagai file sumber, bukan dianggap aktif.

## Fitur utama

Contoh berikut memakai prefix `.`. Akses, limit, API key, dan ketersediaan layanan eksternal mengikuti masing-masing plugin.

| Kategori | Cakupan | Contoh command |
| :--- | :--- | :--- |
| **AI** | Percakapan dan asisten berbasis layanan AI | `.ai halo`, `.openai bantu susun ide` |
| **Downloader** | Media TikTok, Instagram, dan pencarian lagu | `.tiktok <url>`, `.ig <url>`, `.play <judul>` |
| **Sticker / Media & Maker** | Stiker gambar, audio sticker, dan teks kreatif | `.sticker`, `.audiosticker`, `.brat <teks>` |
| **Group Admin** | Kelola anggota, mention, dan sambutan grup | `.kick @user`, `.promote @user`, `.hidetag <teks>`, `.enable welcome` |
| **Mini Games & RPG** | Tebak gambar, tic-tac-toe, dan petualangan | `.tebakgambar`, `.tictactoe`, `.adventure` |
| **Tools** | Kalkulator, QR generator, dan terjemahan | `.calc 2+2`, `.qr <teks>`, `.translate <teks>` |
| **Islamic** | Jadwal salat, surah, dan kisah nabi | `.jadwalsholat jakarta`, `.surah`, `.kisahnabi adam` |
| **Owner / Panel** | Pengaturan limit dan provisioning Pterodactyl | `.addlimit @user <jumlah>`, `.1gb <username>` |

Kirim `.menu` untuk melihat menu yang disusun dari plugin runtime. Command admin/owner/panel memerlukan izin yang sesuai; keberadaan command di tabel tidak berarti seluruh layanan eksternalnya sudah diuji atau tersedia.

<details>
<summary><strong>Audio Sticker: penggunaan dan batas media</strong></summary>

- Kirim/reply **foto, GIF, atau stiker** dengan `.audiosticker`, lalu kirim **audio, voice note, atau video** ke chat yang sama dalam **60 detik**. Sesi terpisah untuk setiap pengirim, termasuk di grup.
- Video maksimal **25 detik** dapat langsung dijadikan stiker animasi bersuara. Video tanpa jalur audio membuka sesi untuk suara terpisah.
- Foto yang di-reply ke audio, atau audio yang di-reply ke foto, dapat langsung digabung.
- Audio lebih panjang dipotong menjadi **25 detik**. Batas input **20 MB**; hasil maksimal **880 KiB**.
- Custom pack: `.audiosticker Nama Pack|Author`. Batalkan: `.audiosticker batal`.
- Alias mencakup `.stikeraudio`, `.stickeraudio`, `.figurinhasom`, dan `.saudio`. Biaya **1 limit per command**; media lanjutan tanpa command tidak memakai limit tambahan.
- Memerlukan `ffmpeg` / `ffprobe`, encoder `libwebp` / `libopus`, serta dependency `sharp` dan `node-webpmux`.

Pemeriksaan offline yang tersedia:

```bash
npm run test:audiosticker
```

Format ini memakai field protobuf tambahan melalui shim pengiriman, bukan penggantian library atau penyuntingan `node_modules`. Tes lokal tidak menggantikan uji tampilan dan pemutaran suara di aplikasi WhatsApp penerima.

</details>

## Keunggulan arsitektur

### Identitas WhatsApp: LID dan PN tetap terpisah

WhatsApp dapat mengirim identitas **LID** (`@lid`) maupun **PN** (`@s.whatsapp.net`). Dispatcher di [`handler.js`](./handler.js) mempertahankan `m.sender` sebagai identitas transport, sedangkan `m.userJid` / konteks `userJid` dipakai sebagai identitas database.

- Jika pemetaan resmi socket tersedia, `findUserId()` di [`lib/simple.js`](./lib/simple.js) memakai `signalRepository.lidMapping.getPNForLID()` untuk menemukan PN.
- Jika pemetaan belum tersedia, LID tetap berada di namespace `@lid`; digit LID **tidak** dianggap sebagai nomor telepon.
- [`lib/user-jid.js`](./lib/user-jid.js) menyediakan resolver untuk lookup pengguna. Pemisahan ini menjaga identitas pesan/mention tetap utuh tanpa memaksakan penggantian suffix JID.

### Transaksi database atomik untuk limit dan reset

[`lib/user-service.js`](./lib/user-service.js) memusatkan transaksi pengguna pada **antrean per-JID dan antrean commit global dalam satu proses**. Pemeriksaan hak akses serta debit limit (`authorizeAndUseLimit`) dilakukan bersama sebelum command berbayar dijalankan, sehingga dua permintaan yang memakai jalur ini tidak sama-sama membelanjakan saldo terakhir.

- `transactUser()` bekerja pada salinan data dan memvalidasi saldo sebelum commit.
- Commit menunggu `db.write()`; kegagalan penulisan memicu rollback perubahan yang dikelola helper.
- `resetLimits()` menyimpan perubahan limit dan penanda `lastReset` bersama. Reset mengikuti tanggal **Asia/Jakarta**, mengisi limit harian menjadi **50**, dan melewati owner serta premium aktif/permanen.
- [`main.js`](./main.js) menjalankan pemeriksaan reset saat startup dan setiap **60 detik**. Reset yang memang jatuh tempo menunggu aktivitas handler terlindungi selesai; reset yang sudah terpenuhi tidak perlu menahan pesan baru.
- Flush database berkala juga memakai antrean layanan yang sama agar tidak menyimpan perubahan sementara di tengah commit.

> **Batas jaminan:** perlindungan race condition ini berlaku untuk operasi melalui layanan dan aktivitas yang terkoordinasi. Ini bukan transaksi lintas proses atau jaminan bahwa seluruh plugin legacy sudah memakai helper. Penulisan langsung, tugas terlepas, dan proses lain berada di luar batas tersebut. Jalankan **satu instance penulis** untuk satu `database.json`.

## Instalasi lokal

### 1. Prasyarat

- **Node.js ≥20**, mengikuti `engines` Baileys yang tercatat di `package-lock.json`. `package.json` proyek **belum menetapkan `engines.node`**, sehingga badge sengaja tidak mengarang versi minimum proyek. `Dockerfile` saat ini memakai `node:26`; itu bukan bukti semua versi Node telah diuji.
- **npm** dan **Git**.
- **FFmpeg + ffprobe**, terutama untuk konversi media dan audio sticker. Pastikan build FFmpeg menyediakan encoder `libwebp` dan `libopus`.
- **ImageMagick / WebP tools** bila fitur media yang digunakan memerlukannya; paket tersebut juga dipasang oleh `Dockerfile`.
- Akun WhatsApp untuk ditautkan dan akses jaringan ke WhatsApp serta API yang dibutuhkan plugin.

Periksa executable sebelum memulai:

```bash
node --version
npm --version
git --version
ffmpeg -version
ffprobe -version
```

### 2. Clone dan pasang dependency

```bash
git clone https://github.com/Regardy/Nagato-new.git
cd Nagato-new
npm install
```

Jalankan seluruh perintah berikutnya dari direktori proyek. Jangan menjalankan `main.js` bersamaan dengan `npm start`.

### 3. Sesuaikan konfigurasi

Edit [`config.js`](./config.js) sebelum startup:

| Pengaturan | Yang perlu disesuaikan |
| :--- | :--- |
| `global.owner`, `global.nomorown`, `global.nameown` | Identitas dan nomor owner milik sendiri |
| `global.pairingNumber`, `global.nomorbot` | Nomor bot dalam format internasional, tanpa `+`, spasi, atau tanda baca |
| `global.namebot`, `global.stickpack`, `global.stickauth` | Nama bot serta identitas pack stiker |
| `global.APIs`, `global.APIKeys` | Provider dan kredensial untuk plugin yang memerlukannya |
| `global.domain`, `global.apikey`, `global.capikey`, `global.egg`, `global.nestid`, `global.loc` | Hanya bila memakai fitur provisioning Pterodactyl |

**Environment variables:** kode konfigurasi saat ini tidak memetakan `process.env` dan entrypoint tidak otomatis memuat `.env`. Memasang `dotenv` sebagai dependency saja tidak mengaktifkannya. Jika ingin menyimpan rahasia di environment, ubah assignment terkait di `config.js` agar membacanya, misalnya:

```js
// Contoh adaptasi manual di config.js, bukan konfigurasi bawaan.
global.apikey = process.env.PANEL_API_KEY || ''
global.capikey = process.env.PANEL_CLIENT_API_KEY || ''
```

Set variabel tersebut lewat environment shell atau panel **sebelum** startup. Jangan menempelkan key asli ke README, screenshot, log, atau commit. `.env` memang diabaikan Git, tetapi `config.js` dilacak Git: jangan commit perubahan lokal yang berisi kredensial. Mengubah nama variabel panel tanpa memetakannya di kode tidak akan berpengaruh.

### 4. Jalankan dan tautkan WhatsApp

```bash
npm start
```

**Pairing Code — alur yang tersedia saat ini:**

1. Isi `global.pairingNumber` di `config.js` dengan nomor bot sendiri.
2. Jalankan bot dan tunggu kode pairing tercetak di terminal/console panel.
3. Di WhatsApp nomor tersebut, buka **Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon**; nama menu dapat berbeda menurut versi aplikasi.
4. Masukkan kode dari console. Setelah tersambung, kredensial disimpan di `sessions/` dan dipakai kembali saat restart.

**QR — belum tersedia sebagai mode siap pakai:** `connectionUpdate` di `main.js` saat ini meminta Pairing Code dan tidak merender event QR. `global.pairing` belum dipakai sebagai sakelar mode, dan tidak ada flag `--qr` yang terhubung ke alur login. Jangan mengandalkan perubahan flag untuk memunculkan QR; mode QR memerlukan perubahan kode tersendiri.

Simpan `sessions/` dan `database.json` secara persisten serta privat. Jangan bagikan isi sesi atau hapus sesi yang masih valid untuk sekadar restart.

## Deployment Pterodactyl

1. Gunakan egg/container Node.js yang memenuhi kebutuhan di atas dan menyediakan **FFmpeg + ffprobe**. Keberadaan plugin panel bukan pengganti runtime dependency.
2. Upload/clone proyek ke direktori kerja server, lalu jalankan `npm install` melalui mekanisme instalasi yang disediakan egg.
3. Isi konfigurasi owner, nomor pairing, dan API yang dipakai. Environment variables panel baru bekerja setelah assignment `process.env` dipetakan seperti contoh di atas.
4. Atur startup menjadi **`npm start`**, atau **`node index.js`** bila egg meminta entrypoint langsung. Ikuti satu jalur startup saja.
5. Buka console untuk membaca Pairing Code. Pertahankan `sessions/` dan `database.json` saat restart/redeploy; jangan jalankan dua server yang menulis database yang sama.

**Hosting bot berbeda dari membuat server panel:** `global.domain`, API key panel, egg/nest/location diperlukan oleh command provisioning seperti `.1gb`, bukan untuk sekadar menjalankan bot di Pterodactyl. Batasi akses fitur tersebut kepada operator yang berwenang.

## Catatan operasional

- Gunakan bot secara bertanggung jawab; jangan spam, mengganggu pengguna lain, atau mengirim broadcast tanpa izin.
- Baileys bukan WhatsApp Business Platform resmi. Jangan menganggap penggunaan bot bebas risiko pembatasan akun.
- API downloader/AI dapat berubah atau berhenti melayani. Kegagalan API tidak selalu berarti instalasi bot rusak.
- Repositori juga berisi plugin berkategori dewasa; tinjau dan nonaktifkan yang tidak sesuai sebelum membuka bot ke grup atau pengguna umum.
- Backup database dan sesi secara privat sebelum maintenance. Jangan sertakan keduanya dalam commit atau paket publik.
- Perubahan README ini mendokumentasikan kode yang ada; bukan bukti pairing, semua plugin, atau deployment live telah diuji.

## Credits & Thanks

- **Regardy** — pemilik dan pengelola [repositori NAGATO MD](https://github.com/Regardy/Nagato-new).
- **ShirokamiRyzen** — base [Nao-MD](https://github.com/ShirokamiRyzen/Nao-MD), sesuai kredit README sebelumnya.
- **Hilman / himanackerman** — author yang tercantum di `package.json` dan repositori asal yang tercatat di metadata proyek.
- **WhiskeySockets / Baileys** dan para pengelola dependency — fondasi konektivitas serta ekosistem library.
- **Manjuu, Yongshi, Yostar, dan komite produksi anime Azur Lane** — karakter dan artwork **Nagato (長門)**. Banner lokal berasal dari [halaman karakter resmi Azur Lane THE ANIMATION](https://azurlane-anime.jp/character/30.html), [gambar sumber resmi](https://azurlane-anime.jp/character/images/30_m.jpg), disimpan tanpa modifikasi. Artwork tetap milik pemegang hak masing-masing; bukan aset berlisensi GPL dan bukan klaim afiliasi resmi.
- **[Shields.io](https://shields.io/)** — generator badge; salinan SVG disimpan lokal agar seluruh gambar README memakai path relatif. Perbarui badge plugin bila inventaris berubah.

Lisensi kode mengikuti [`LICENSE`](./LICENSE) dan metadata `GPL-3.0-or-later` di `package.json`; hak artwork terpisah dari lisensi kode.

---

<div align="center">
<p><em>NAGATO MD · Sakura Empire, modular by design.</em></p>
</div>
